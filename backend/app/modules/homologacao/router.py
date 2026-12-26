from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    AdminAtual,
    LeitorAtual,
    SessaoBanco,
    exigir_admin,
)
from app.modules.homologacao import service
from app.modules.homologacao.schemas import (
    ConferenciaSaida,
    HomologarEntrada,
    ReabrirEntrada,
    ResultadoSaida,
)
from app.modules.leitura import responder
from app.services.email.base import ServicoEmail
from app.services.email.brevo import obter_email

router = APIRouter(tags=["resultado final"])


@router.get("/resultado")
def resultado(sessao: SessaoBanco, leitor: LeitorAtual) -> ResultadoSaida:
    """Vencedor, pódio e a posição de quem pede. `homologado_em` nulo: ainda não saiu."""
    return responder(
        sessao,
        ("resultado",),
        lambda agora: service.consultar(sessao, leitor, agora),
        de=leitor,
    )


@router.get("/homologacao", dependencies=[Depends(exigir_admin)])
def conferencia(
    sessao: SessaoBanco,
    campeao_id: Annotated[int | None, Query(ge=1, le=ID_MAXIMO)] = None,
) -> ConferenciaSaida:
    """O que falta e como ficaria o resultado, com o campeão sugerido ou com outro."""
    return service.conferir(sessao, campeao_id, agora_utc())


@router.post("/homologacao")
def homologar(
    dados: HomologarEntrada,
    sessao: SessaoBanco,
    administrador: AdminAtual,
    tarefas: BackgroundTasks,
    email: Annotated[ServicoEmail | None, Depends(obter_email)],
) -> ResultadoSaida:
    """Publica o vencedor e trava placares, regras e pagamentos."""
    publicado = service.homologar(sessao, dados, administrador, agora_utc())
    if email is not None:
        destinatarios, texto = service.montar_aviso(sessao, publicado)
        tarefas.add_task(service.enviar_aviso, email, destinatarios, texto)
    return publicado


@router.post("/homologacao/reabrir")
def reabrir(
    dados: ReabrirEntrada, sessao: SessaoBanco, administrador: AdminAtual
) -> ConferenciaSaida:
    """Tira o resultado do ar e destrava tudo. O motivo fica no histórico."""
    return service.reabrir(sessao, dados.motivo, administrador, agora_utc())
