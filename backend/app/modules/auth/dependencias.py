"""Dependências para proteger rotas: LeitorAtual, UsuarioAtual e exigir_admin."""

from dataclasses import dataclass
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core import seguranca
from app.core.config import settings
from app.core.database import obter_sessao
from app.core.erros import ErroApi
from app.core.memoria import VALIDADE_MAXIMA, acessos
from app.core.tempo import agora_utc
from app.modules.auth import repository
from app.modules.auth.models import Perfil, Sessao, Usuario
from app.modules.auth.schemas import AcessoSaida, Leitor, UsuarioSaida
from app.modules.auth.service import VALIDADE_SESSAO, NovoAcesso

COOKIE = "renovacao"
CAMINHO_COOKIE = "/api/auth"

SessaoBanco = Annotated[Session, Depends(obter_sessao)]
_bearer = HTTPBearer(auto_error=False, description="token_acesso devolvido pelo login")
Credencial = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


@dataclass(frozen=True)
class Acesso:
    usuario: Usuario
    sessao_id: int


def acesso_atual(sessao: SessaoBanco, credencial: Credencial) -> Acesso:
    ids = seguranca.ler_jwt(credencial.credentials) if credencial else None
    usuario = repository.usuario_da_sessao(sessao, *ids, agora_utc()) if ids else None
    if usuario is None:
        raise ErroApi(401, "Entre para continuar", {"WWW-Authenticate": "Bearer"})
    return Acesso(usuario, ids[1])


AcessoAtual = Annotated[Acesso, Depends(acesso_atual)]


def usuario_atual(acesso: AcessoAtual) -> Usuario:
    return acesso.usuario


UsuarioAtual = Annotated[Usuario, Depends(usuario_atual)]


def leitor_atual(sessao: SessaoBanco, credencial: Credencial) -> Leitor:
    """Para rotas que só leem: confere o login na memória, sem acordar o banco.

    Quem grava deve usar UsuarioAtual ou AdminAtual, que sempre consultam o banco.
    """
    agora = agora_utc()
    ids = seguranca.ler_jwt(credencial.credentials) if credencial else None
    leitor = acessos.ler(ids, agora) if ids else None
    if leitor is None:
        versao = acessos.versao
        acesso = acesso_atual(sessao, credencial)
        usuario = acesso.usuario
        leitor = Leitor(usuario.id, usuario.nome, usuario.perfil, usuario.participa)
        registro = sessao.get(Sessao, acesso.sessao_id)
        if registro is not None:
            ate = min(registro.expira_em, agora + VALIDADE_MAXIMA)
            acessos.guardar(ids, versao, leitor, agora, ate)
    return leitor


LeitorAtual = Annotated[Leitor, Depends(leitor_atual)]


def exigir_admin(usuario: UsuarioAtual) -> Usuario:
    if usuario.perfil is not Perfil.ADMIN:
        raise ErroApi(403, "Só o administrador pode fazer isso")
    return usuario


AdminAtual = Annotated[Usuario, Depends(exigir_admin)]


def conferir_origem(requisicao: Request) -> None:
    """Nas rotas que usam o cookie, impede que outro site aja em nome da pessoa."""
    origem = requisicao.headers.get("origin")
    if origem is None:
        return
    mesmo_endereco = urlsplit(origem).netloc == requisicao.headers.get("host")
    if not mesmo_endereco and origem not in {*settings.lista_cors, settings.url_front}:
        raise ErroApi(403, "Origem não permitida")


def ip_do_cliente(requisicao: Request) -> str:
    return requisicao.client.host[:64] if requisicao.client else "desconhecido"


IpCliente = Annotated[str, Depends(ip_do_cliente)]


def responder_acesso(resposta: Response, acesso: NovoAcesso) -> AcessoSaida:
    resposta.headers["Cache-Control"] = "no-store"
    if acesso.token_renovacao:
        resposta.set_cookie(
            COOKIE,
            acesso.token_renovacao,
            max_age=int(VALIDADE_SESSAO.total_seconds()),
            path=CAMINHO_COOKIE,
            httponly=True,
            secure=settings.cookie_seguro,
            samesite="lax",
        )
    return AcessoSaida(
        token_acesso=acesso.jwt,
        expira_em_segundos=int(seguranca.VALIDADE_JWT.total_seconds()),
        usuario=UsuarioSaida.model_validate(acesso.usuario),
    )
