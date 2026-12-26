import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core import seguranca
from app.core.config import settings
from app.core.erros import ErroApi
from app.modules.auth import repository
from app.modules.auth.models import (
    Perfil,
    Sessao,
    TentativaLogin,
    TokenSenha,
    Usuario,
)
from app.services.email.base import FalhaEnvio, ServicoEmail

logger = logging.getLogger(__name__)

VALIDADE_SESSAO = timedelta(days=30)
TOLERANCIA_REUSO = timedelta(seconds=60)
JANELA_TENTATIVAS = timedelta(minutes=15)
FALHAS_POR_EMAIL_E_IP = 5
FALHAS_POR_EMAIL = 20
VALIDADE_LINK_SENHA = timedelta(hours=1)
VALIDADE_LINK_ADMIN = timedelta(hours=24)
PEDIDOS_DE_SENHA_POR_HORA = 3


@dataclass(frozen=True)
class NovoAcesso:
    usuario: Usuario
    jwt: str
    # None quando o navegador já recebeu o token de renovação mais recente.
    token_renovacao: str | None


def criar_usuario(
    sessao: Session, nome: str, email: str, senha: str, perfil: Perfil, agora: datetime
) -> Usuario:
    usuario = Usuario(
        nome=nome,
        email=email,
        senha_hash=seguranca.gerar_hash(senha),
        perfil=perfil,
        ativo=True,
        criado_em=agora,
    )
    sessao.add(usuario)
    sessao.flush()
    return usuario


def abrir_sessao(sessao: Session, usuario: Usuario, agora: datetime) -> NovoAcesso:
    token = seguranca.novo_token()
    registro = Sessao(
        usuario_id=usuario.id,
        token_hash=seguranca.hash_token(token),
        criada_em=agora,
        renovada_em=agora,
        expira_em=agora + VALIDADE_SESSAO,
    )
    sessao.add(registro)
    sessao.flush()
    return NovoAcesso(
        usuario, seguranca.criar_jwt(usuario.id, registro.id, agora), token
    )


def _registrar_tentativa(sessao: Session, email: str, ip: str, agora: datetime) -> None:
    """Conta antes de conferir a senha, para pedidos simultâneos não furarem o limite."""
    tentativa = TentativaLogin(email=email, ip=ip, momento=agora)
    sessao.add(tentativa)
    sessao.commit()

    desde = agora - JANELA_TENTATIVAS
    if (
        repository.contar_tentativas(sessao, email, desde, ip) > FALHAS_POR_EMAIL_E_IP
        or repository.contar_tentativas(sessao, email, desde) > FALHAS_POR_EMAIL
    ):
        # Pedido recusado não prolonga o bloqueio.
        sessao.delete(tentativa)
        sessao.commit()
        raise ErroApi(
            429,
            "Muitas tentativas. Aguarde 15 minutos ou redefina a senha.",
            {"Retry-After": str(int(JANELA_TENTATIVAS.total_seconds()))},
        )


def entrar(
    sessao: Session, email: str, senha: str, ip: str, agora: datetime
) -> NovoAcesso:
    _registrar_tentativa(sessao, email, ip, agora)
    usuario = repository.usuario_por_email(sessao, email)
    if not seguranca.conferir_senha(usuario.senha_hash if usuario else None, senha):
        raise ErroApi(401, "E-mail ou senha incorretos")
    if not usuario.ativo:
        raise ErroApi(403, "Conta desativada. Fale com o administrador.")

    repository.apagar_tentativas(sessao, email, ip)
    repository.limpar_vencidos(sessao, agora - timedelta(days=1), agora)
    acesso = abrir_sessao(sessao, usuario, agora)
    sessao.commit()
    return acesso


def renovar(sessao: Session, token: str | None, agora: datetime) -> NovoAcesso:
    vencida = ErroApi(401, "Sessão encerrada. Entre novamente.")
    if not token:
        raise vencida
    token_hash = seguranca.hash_token(token)
    registro = repository.travar_sessao_por_token(sessao, token_hash)
    if registro is None or registro.encerrada_em or registro.expira_em <= agora:
        raise vencida
    usuario = sessao.get(Usuario, registro.usuario_id)
    if usuario is None or not usuario.ativo:
        raise vencida

    jwt = seguranca.criar_jwt(usuario.id, registro.id, agora)
    if registro.token_anterior_hash == token_hash:
        if agora - registro.renovada_em <= TOLERANCIA_REUSO:
            return NovoAcesso(usuario, jwt, None)
        # Um token já trocado voltou a aparecer: pode ter sido copiado.
        logger.warning(
            "Token de renovação reutilizado. Sessão %s encerrada", registro.id
        )
        registro.encerrada_em = agora
        sessao.commit()
        raise vencida

    novo = seguranca.novo_token()
    registro.token_anterior_hash = token_hash
    registro.token_hash = seguranca.hash_token(novo)
    registro.renovada_em = agora
    registro.expira_em = agora + VALIDADE_SESSAO
    sessao.commit()
    return NovoAcesso(usuario, jwt, novo)


def sair(sessao: Session, token: str | None, agora: datetime) -> None:
    if not token:
        return
    registro = repository.travar_sessao_por_token(sessao, seguranca.hash_token(token))
    if registro is not None and registro.encerrada_em is None:
        registro.encerrada_em = agora
        sessao.commit()


def trocar_senha(
    sessao: Session,
    usuario: Usuario,
    sessao_id: int,
    atual: str,
    nova: str,
    ip: str,
    agora: datetime,
) -> None:
    _registrar_tentativa(sessao, usuario.email, ip, agora)
    if not seguranca.conferir_senha(usuario.senha_hash, atual):
        raise ErroApi(400, "Senha atual incorreta")
    _gravar_senha(sessao, usuario, nova, agora, manter_sessao=sessao_id)
    sessao.commit()


def _gravar_senha(
    sessao: Session,
    usuario: Usuario,
    senha: str,
    agora: datetime,
    manter_sessao: int | None = None,
) -> None:
    usuario.senha_hash = seguranca.gerar_hash(senha)
    repository.encerrar_sessoes(sessao, usuario.id, agora, exceto=manter_sessao)
    repository.invalidar_tokens_senha(sessao, usuario.id, agora)
    repository.apagar_tentativas(sessao, usuario.email)


def criar_link_senha(
    sessao: Session, usuario: Usuario, agora: datetime, criado_por: int | None = None
) -> tuple[str, datetime]:
    token = seguranca.novo_token()
    expira = agora + (VALIDADE_LINK_ADMIN if criado_por else VALIDADE_LINK_SENHA)
    sessao.add(
        TokenSenha(
            usuario_id=usuario.id,
            token_hash=seguranca.hash_token(token),
            criado_em=agora,
            expira_em=expira,
            criado_por=criado_por,
        )
    )
    sessao.flush()
    # Depois do "#", o token não é enviado ao servidor do site nem fica em logs.
    return f"{settings.url_front}/redefinir-senha#{token}", expira


def pedir_link_senha(sessao: Session, email: str, agora: datetime) -> str | None:
    """Devolve o link a enviar, ou None se não houver o que enviar."""
    usuario = repository.usuario_por_email(sessao, email)
    if usuario is None or not usuario.ativo:
        return None
    pedidos = repository.contar_pedidos_de_senha(
        sessao, usuario.id, agora - timedelta(hours=1)
    )
    if pedidos >= PEDIDOS_DE_SENHA_POR_HORA:
        return None
    link, _ = criar_link_senha(sessao, usuario, agora)
    sessao.commit()
    return link


def enviar_link_senha(servico: ServicoEmail, email: str, link: str) -> None:
    texto = (
        "Recebemos um pedido para criar uma nova senha no Bolão do Brasileirão.\n\n"
        f"Abra este link em até 1 hora:\n{link}\n\n"
        "Se não foi você, ignore este e-mail. Sua senha continua a mesma."
    )
    try:
        servico.enviar(email, "Nova senha do Bolão do Brasileirão", texto)
    except FalhaEnvio as erro:
        logger.error("E-mail de nova senha não enviado: %s", erro)


def redefinir_senha(sessao: Session, token: str, senha: str, agora: datetime) -> None:
    registro = repository.travar_token_senha(sessao, seguranca.hash_token(token))
    usuario = sessao.get(Usuario, registro.usuario_id) if registro else None
    if (
        registro is None
        or registro.usado_em is not None
        or registro.expira_em <= agora
        or not usuario.ativo
    ):
        raise ErroApi(400, "Link inválido, vencido ou já utilizado. Peça um novo.")
    _gravar_senha(sessao, usuario, senha, agora)
    sessao.commit()
