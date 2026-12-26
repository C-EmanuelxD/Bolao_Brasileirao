import hmac
import logging
import time
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.database import obter_fabrica, obter_sessao
from app.modules.homologacao import trava
from app.modules.leitura import responder
from app.modules.sincronizacao import service
from app.modules.sincronizacao.eventos import eventos
from app.modules.sincronizacao.models import Origem
from app.modules.sincronizacao.webhook import assinatura_valida
from app.services.resultados.base import FonteResultados
from app.services.resultados.goal_api import obter_fonte

logger = logging.getLogger(__name__)
router = APIRouter(tags=["sincronização"])

TAMANHO_MAXIMO_WEBHOOK = 256 * 1024

Fabrica = Annotated[sessionmaker[Session], Depends(obter_fabrica)]
Fonte = Annotated[FonteResultados, Depends(obter_fonte)]


class SituacaoSincronizacao(BaseModel):
    ultima_atualizacao: datetime | None
    ultima_tentativa: datetime | None
    funcionando: bool
    erro: str | None
    cota_restante: int | None


def exigir_agendador(x_agendador_token: Annotated[str, Header()] = "") -> None:
    if not settings.agendador_token:
        raise HTTPException(503, "AGENDADOR_TOKEN não configurado")
    if not hmac.compare_digest(
        x_agendador_token.encode(), settings.agendador_token.encode()
    ):
        raise HTTPException(401, "Token do agendador inválido")


@router.get("/sincronizacao")
def situacao(
    sessao: Annotated[Session, Depends(obter_sessao)],
) -> SituacaoSincronizacao:
    return responder(sessao, ("sincronizacao",), lambda _: _situacao(sessao))


def _situacao(sessao: Session) -> SituacaoSincronizacao:
    ultima = service.ultima(sessao)
    boa = service.ultima(sessao, sucesso=True)
    # Com o resultado publicado, a busca para de propósito: não é uma falha.
    parada = trava.homologado(sessao)
    return SituacaoSincronizacao(
        ultima_atualizacao=boa.fim if boa else None,
        ultima_tentativa=ultima.fim if ultima else None,
        funcionando=parada or bool(ultima and ultima.sucesso),
        erro=ultima.erro if ultima and not parada else None,
        cota_restante=ultima.cota_restante if ultima else None,
    )


@router.post(
    "/sincronizacao/executar", status_code=202, dependencies=[Depends(exigir_agendador)]
)
def executar(
    tarefas: BackgroundTasks, fabrica: Fabrica, fonte: Fonte, forcar: bool = False
) -> dict[str, str]:
    """Chamada a cada 2 minutos pelo agendador externo. O trabalho segue após a resposta.

    Sem nada a fazer, não consulta o banco.
    """
    tarefas.add_task(service.sincronizar, fabrica, fonte, Origem.AGENDADOR, forcar)
    return {"status": "aceito"}


@router.post("/webhooks/goal-api")
async def webhook_goal_api(
    requisicao: Request,
    tarefas: BackgroundTasks,
    fabrica: Fabrica,
    fonte: Fonte,
    x_goal_signature: Annotated[str | None, Header()] = None,
) -> dict[str, str]:
    """O aviso serve só de gatilho: os dados são sempre buscados na API."""
    if not settings.goal_webhook_secret:
        raise HTTPException(503, "GOAL_WEBHOOK_SECRET não configurado")
    corpo = bytearray()
    async for parte in requisicao.stream():
        corpo += parte
        if len(corpo) > TAMANHO_MAXIMO_WEBHOOK:
            raise HTTPException(413, "Aviso grande demais")
    if not assinatura_valida(
        bytes(corpo), x_goal_signature, settings.goal_webhook_secret, time.time()
    ):
        raise HTTPException(401, "Assinatura inválida")
    # %r impede que quebras de linha no corpo criem linhas falsas no log.
    logger.info("Webhook recebido: %r", bytes(corpo[:2000]).decode(errors="replace"))
    tarefas.add_task(service.sincronizar, fabrica, fonte, Origem.WEBHOOK)
    return {"status": "recebido"}


@router.get("/eventos")
async def acompanhar() -> StreamingResponse:
    """Fluxo SSE. Ao receber "jogos_atualizados", a tela busca os jogos de novo."""
    if eventos.lotado:
        raise HTTPException(503, "Limite de conexões atingido")
    return StreamingResponse(
        eventos.assinar(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
