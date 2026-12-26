from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    AdminAtual,
    SessaoBanco,
    exigir_admin,
    responder_acesso,
)
from app.modules.auth.schemas import AcessoSaida, UsuarioSaida
from app.modules.participantes import repository, service
from app.modules.participantes.schemas import (
    CadastroEntrada,
    ConsultaConviteEntrada,
    ConsultaConviteSaida,
    ConviteCriado,
    ConviteEntrada,
    ConviteSaida,
    LinkSenhaSaida,
    ParticipanteEdicao,
)
from app.services.email.base import ServicoEmail
from app.services.email.brevo import obter_email

# Rotas abertas: quem usa o convite ainda não tem conta.
publico = APIRouter(tags=["convites"])
admin = APIRouter(dependencies=[Depends(exigir_admin)])


@publico.post("/convites/consultar")
def consultar(
    dados: ConsultaConviteEntrada, sessao: SessaoBanco
) -> ConsultaConviteSaida:
    convite = service.consultar_convite(sessao, dados.token, agora_utc())
    if convite is None:
        return ConsultaConviteSaida(valido=False)
    return ConsultaConviteSaida(valido=True, email=convite.email)


@publico.post("/auth/cadastro", status_code=201)
def cadastro(
    dados: CadastroEntrada, sessao: SessaoBanco, resposta: Response
) -> AcessoSaida:
    return responder_acesso(resposta, service.cadastrar(sessao, dados, agora_utc()))


@admin.post("/convites", status_code=201, tags=["convites"])
def criar_convite(
    dados: ConviteEntrada,
    sessao: SessaoBanco,
    administrador: AdminAtual,
    email: Annotated[ServicoEmail | None, Depends(obter_email)],
    resposta: Response,
) -> ConviteCriado:
    """O link aparece só nesta resposta."""
    resposta.headers["Cache-Control"] = "no-store"
    return service.criar_convite(sessao, dados, administrador, email, agora_utc())


@admin.get("/convites", tags=["convites"])
def convites(sessao: SessaoBanco) -> list[ConviteSaida]:
    return service.listar_convites(sessao, agora_utc())


@admin.delete("/convites/{convite_id}", status_code=204, tags=["convites"])
def revogar(convite_id: int, sessao: SessaoBanco) -> None:
    service.revogar_convite(sessao, convite_id, agora_utc())


@admin.get("/participantes", response_model=list[UsuarioSaida], tags=["participantes"])
def participantes(sessao: SessaoBanco):
    return repository.listar_usuarios(sessao)


@admin.patch(
    "/participantes/{usuario_id}", response_model=UsuarioSaida, tags=["participantes"]
)
def editar(
    usuario_id: int,
    dados: ParticipanteEdicao,
    sessao: SessaoBanco,
    administrador: AdminAtual,
):
    return service.editar(sessao, usuario_id, dados, administrador, agora_utc())


@admin.post("/participantes/{usuario_id}/link-senha", tags=["participantes"])
def link_senha(
    usuario_id: int, sessao: SessaoBanco, administrador: AdminAtual, resposta: Response
) -> LinkSenhaSaida:
    """Para quando a pessoa esquecer a senha e o e-mail não estiver disponível."""
    resposta.headers["Cache-Control"] = "no-store"
    return service.gerar_link_senha(sessao, usuario_id, administrador, agora_utc())
