from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, Response

from app.core.config import settings
from app.core.erros import ErroApi
from app.core.tempo import agora_utc
from app.modules.auth import service
from app.modules.auth.dependencias import (
    CAMINHO_COOKIE,
    COOKIE,
    AcessoAtual,
    IpCliente,
    SessaoBanco,
    UsuarioAtual,
    conferir_origem,
    responder_acesso,
)
from app.modules.auth.schemas import (
    AcessoSaida,
    EsqueciSenhaEntrada,
    LoginEntrada,
    Mensagem,
    RedefinirSenhaEntrada,
    TrocaSenhaEntrada,
    UsuarioSaida,
)
from app.services.email.base import ServicoEmail
from app.services.email.brevo import obter_email

router = APIRouter(prefix="/auth", tags=["login"])

TokenRenovacao = Annotated[str | None, Cookie(alias=COOKIE, include_in_schema=False)]


@router.post("/login")
def login(
    dados: LoginEntrada, sessao: SessaoBanco, ip: IpCliente, resposta: Response
) -> AcessoSaida:
    acesso = service.entrar(sessao, dados.email, dados.senha, ip, agora_utc())
    return responder_acesso(resposta, acesso)


@router.post("/renovar", dependencies=[Depends(conferir_origem)])
def renovar(
    sessao: SessaoBanco, resposta: Response, token: TokenRenovacao = None
) -> AcessoSaida:
    """Usa o cookie do login para devolver um novo token de acesso."""
    return responder_acesso(resposta, service.renovar(sessao, token, agora_utc()))


@router.post("/sair", status_code=204, dependencies=[Depends(conferir_origem)])
def sair(sessao: SessaoBanco, resposta: Response, token: TokenRenovacao = None) -> None:
    service.sair(sessao, token, agora_utc())
    resposta.delete_cookie(
        COOKIE,
        path=CAMINHO_COOKIE,
        httponly=True,
        secure=settings.cookie_seguro,
        samesite="lax",
    )


@router.get("/eu")
def eu(usuario: UsuarioAtual) -> UsuarioSaida:
    return UsuarioSaida.model_validate(usuario)


@router.post("/senha", status_code=204)
def trocar_senha(
    dados: TrocaSenhaEntrada, sessao: SessaoBanco, acesso: AcessoAtual, ip: IpCliente
) -> None:
    """Encerra as sessões nos outros aparelhos."""
    service.trocar_senha(
        sessao,
        acesso.usuario,
        acesso.sessao_id,
        dados.senha_atual,
        dados.senha_nova,
        ip,
        agora_utc(),
    )


@router.post("/senha/esqueci", status_code=202)
def esqueci_senha(
    dados: EsqueciSenhaEntrada,
    sessao: SessaoBanco,
    tarefas: BackgroundTasks,
    email: Annotated[ServicoEmail | None, Depends(obter_email)],
) -> Mensagem:
    if email is None:
        raise ErroApi(
            503, "Envio de e-mail indisponível. Peça um link ao administrador."
        )
    link = service.pedir_link_senha(sessao, dados.email, agora_utc())
    if link:
        tarefas.add_task(service.enviar_link_senha, email, dados.email, link)
    return Mensagem(mensagem="Se o e-mail estiver cadastrado, você receberá um link.")


@router.post("/senha/redefinir", status_code=204)
def redefinir_senha(dados: RedefinirSenhaEntrada, sessao: SessaoBanco) -> None:
    service.redefinir_senha(sessao, dados.token, dados.senha_nova, agora_utc())
