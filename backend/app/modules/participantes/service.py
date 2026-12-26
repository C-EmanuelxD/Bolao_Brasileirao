import logging
from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import seguranca
from app.core.config import settings
from app.core.erros import ErroApi
from app.modules.auditoria import service as auditoria
from app.modules.auditoria.models import Acao
from app.modules.auth import repository as auth_repository
from app.modules.auth import service as auth_service
from app.modules.auth.models import Perfil, Usuario
from app.modules.homologacao import trava
from app.modules.pagamentos import repository as pagamentos_repository
from app.modules.participantes import repository
from app.modules.participantes.models import Convite
from app.modules.participantes.schemas import (
    CadastroEntrada,
    ConviteCriado,
    ConviteEntrada,
    ConviteSaida,
    LinkSenhaSaida,
    ParticipanteEdicao,
    SituacaoConvite,
)
from app.services.email.base import FalhaEnvio, ServicoEmail

logger = logging.getLogger(__name__)


# Convites


def situacao(convite: Convite, agora: datetime) -> SituacaoConvite:
    if convite.revogado_em is not None:
        return SituacaoConvite.REVOGADO
    if convite.usos >= convite.limite_usos:
        return SituacaoConvite.ESGOTADO
    if convite.expira_em <= agora:
        return SituacaoConvite.VENCIDO
    return SituacaoConvite.VALIDO


def _campos(convite: Convite, agora: datetime) -> dict:
    campos = {
        n: getattr(convite, n) for n in ConviteSaida.model_fields if n != "situacao"
    }
    return {**campos, "situacao": situacao(convite, agora)}


def listar_convites(sessao: Session, agora: datetime) -> list[ConviteSaida]:
    return [
        ConviteSaida(**_campos(c, agora)) for c in repository.listar_convites(sessao)
    ]


def criar_convite(
    sessao: Session,
    dados: ConviteEntrada,
    admin: Usuario,
    servico: ServicoEmail | None,
    agora: datetime,
) -> ConviteCriado:
    if dados.email and auth_repository.usuario_por_email(sessao, dados.email):
        raise ErroApi(409, "Já existe uma conta com este e-mail")
    token = seguranca.novo_token()
    convite = Convite(
        token_hash=seguranca.hash_token(token),
        email=dados.email,
        limite_usos=dados.limite_usos,
        usos=0,
        criado_por=admin.id,
        criado_em=agora,
        expira_em=agora + timedelta(days=dados.validade_dias),
    )
    sessao.add(convite)
    sessao.commit()

    # Depois do "#", o token não é enviado ao servidor do site nem fica em logs.
    link = f"{settings.url_front}/convite#{token}"
    enviado = _enviar_convite(servico, dados.email, link, dados.validade_dias)
    return ConviteCriado(**_campos(convite, agora), link=link, email_enviado=enviado)


def _enviar_convite(
    servico: ServicoEmail | None, email: str | None, link: str, dias: int
) -> bool:
    if servico is None or email is None:
        return False
    prazo = "1 dia" if dias == 1 else f"{dias} dias"
    texto = (
        "Você foi convidado para o Bolão do Brasileirão.\n\n"
        f"Crie sua conta em até {prazo}:\n{link}\n\n"
        "O convite é pessoal e só funciona com este e-mail."
    )
    try:
        servico.enviar(email, "Convite para o Bolão do Brasileirão", texto)
    except FalhaEnvio as erro:
        logger.error("Convite não enviado por e-mail: %s", erro)
        return False
    return True


def revogar_convite(sessao: Session, convite_id: int, agora: datetime) -> None:
    convite = sessao.get(Convite, convite_id)
    if convite is None:
        raise ErroApi(404, "Convite não encontrado")
    if convite.revogado_em is None:
        convite.revogado_em = agora
        sessao.commit()


def consultar_convite(sessao: Session, token: str, agora: datetime) -> Convite | None:
    convite = repository.convite_por_token(sessao, seguranca.hash_token(token))
    if convite is None or situacao(convite, agora) is not SituacaoConvite.VALIDO:
        return None
    return convite


def cadastrar(
    sessao: Session, dados: CadastroEntrada, agora: datetime
) -> auth_service.NovoAcesso:
    # Uma conta nova entra no ranking, então não cabe em um resultado publicado.
    trava.travar_aberto(sessao)
    # A trava faz cadastros simultâneos com o mesmo convite entrarem um de cada vez.
    convite = repository.convite_por_token(
        sessao, seguranca.hash_token(dados.token), travar=True
    )
    if convite is None or situacao(convite, agora) is not SituacaoConvite.VALIDO:
        raise ErroApi(400, "Convite inválido, vencido ou já utilizado")
    if convite.email and convite.email != dados.email:
        raise ErroApi(400, "Este convite foi feito para outro e-mail")

    ja_existe = ErroApi(409, "Já existe uma conta com este e-mail")
    if auth_repository.usuario_por_email(sessao, dados.email):
        raise ja_existe
    try:
        usuario = auth_service.criar_usuario(
            sessao, dados.nome, dados.email, dados.senha, Perfil.PARTICIPANTE, agora
        )
    except IntegrityError as erro:  # cadastro simultâneo por outro convite
        raise ja_existe from erro
    convite.usos += 1
    acesso = auth_service.abrir_sessao(sessao, usuario, agora)
    sessao.commit()
    return acesso


# Gestão de participantes


def _buscar(sessao: Session, usuario_id: int) -> Usuario:
    usuario = sessao.get(Usuario, usuario_id)
    if usuario is None:
        raise ErroApi(404, "Participante não encontrado")
    return usuario


def editar(
    sessao: Session,
    usuario_id: int,
    dados: ParticipanteEdicao,
    admin: Usuario,
    agora: datetime,
) -> Usuario:
    trava.travar(sessao)  # contra uma confirmação de pagamento simultânea
    admins = repository.travar_admins_ativos(sessao)
    usuario = _buscar(sessao, usuario_id)
    mudancas = {
        nome: valor
        for nome, valor in dados.model_dump(exclude_none=True).items()
        if valor != getattr(usuario, nome)
    }
    if not mudancas:
        return usuario

    if "participa" in mudancas:
        trava.exigir_aberto(sessao)

    deixa_de_ser_admin = (
        mudancas.get("ativo") is False or mudancas.get("perfil") is Perfil.PARTICIPANTE
    )
    if deixa_de_ser_admin and [a.id for a in admins] == [usuario.id]:
        raise ErroApi(409, "O bolão precisa de pelo menos um administrador ativo")

    if mudancas.get("participa") is False and pagamentos_repository.existe_pago(
        sessao, usuario.id
    ):
        raise ErroApi(409, "Desfaça o pagamento antes de tirar a pessoa do bolão")

    email_novo = mudancas.get("email", usuario.email)
    if email_novo != usuario.email:
        if auth_repository.usuario_por_email(sessao, email_novo):
            raise ErroApi(409, "Já existe uma conta com este e-mail")
        # Links enviados ao endereço antigo deixam de valer.
        auth_repository.invalidar_tokens_senha(sessao, usuario.id, agora)
    if mudancas.get("ativo") is False:
        auth_repository.encerrar_sessoes(sessao, usuario.id, agora)
        auth_repository.invalidar_tokens_senha(sessao, usuario.id, agora)

    # Nome e e-mail são dados pessoais: o histórico só diz que mudaram.
    publicos = [nome for nome in ("perfil", "ativo", "participa") if nome in mudancas]
    pessoais = {nome: "alterado" for nome in ("nome", "email") if nome in mudancas}
    auditoria.registrar(
        sessao,
        admin,
        Acao.PARTICIPANTE_EDITADO,
        usuario.id,
        {nome: getattr(usuario, nome) for nome in publicos} or None,
        {nome: mudancas[nome] for nome in publicos} | pessoais,
        agora,
    )
    for nome, valor in mudancas.items():
        setattr(usuario, nome, valor)
    try:
        sessao.commit()
    except IntegrityError as erro:
        raise ErroApi(409, "Já existe uma conta com este e-mail") from erro
    return usuario


def gerar_link_senha(
    sessao: Session, usuario_id: int, admin: Usuario, agora: datetime
) -> LinkSenhaSaida:
    usuario = _buscar(sessao, usuario_id)
    if not usuario.ativo:
        raise ErroApi(409, "Reative a conta antes de gerar o link")
    auth_repository.invalidar_tokens_senha(sessao, usuario.id, agora)
    link, expira_em = auth_service.criar_link_senha(sessao, usuario, agora, admin.id)
    sessao.commit()
    return LinkSenhaSaida(link=link, expira_em=expira_em)
