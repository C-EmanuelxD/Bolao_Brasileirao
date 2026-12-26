import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.database import obter_fabrica
from app.core.erros import ErroApi
from app.modules.auditoria.router import router as auditoria_router
from app.modules.auth.router import router as auth_router
from app.modules.bolao.router import router as bolao_router
from app.modules.homologacao.router import router as homologacao_router
from app.modules.jogos.router import router as jogos_router
from app.modules.pagamentos.router import router as pagamentos_router
from app.modules.palpites.router import router as palpites_router
from app.modules.participantes.router import admin as participantes_admin_router
from app.modules.participantes.router import publico as participantes_publico_router
from app.modules.ranking.router import router as ranking_router
from app.modules.sincronizacao.router import router as sincronizacao_router

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
)
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

app = FastAPI(title="Bolão do Brasileirão")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.lista_cors,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router, prefix="/api")
app.include_router(participantes_publico_router, prefix="/api")
app.include_router(participantes_admin_router, prefix="/api")
app.include_router(jogos_router, prefix="/api")
app.include_router(palpites_router, prefix="/api")
app.include_router(bolao_router, prefix="/api")
app.include_router(ranking_router, prefix="/api")
app.include_router(pagamentos_router, prefix="/api")
app.include_router(homologacao_router, prefix="/api")
app.include_router(auditoria_router, prefix="/api")
app.include_router(sincronizacao_router, prefix="/api")


@app.exception_handler(ErroApi)
def responder_erro(_: Request, erro: ErroApi) -> JSONResponse:
    return JSONResponse({"detail": erro.mensagem}, erro.status, erro.cabecalhos)


@app.get("/health")
def health() -> dict[str, str]:
    """Responde 200 mesmo sem banco, para a hospedagem não reiniciar o servidor à toa."""
    try:
        with obter_fabrica()() as sessao:
            sessao.execute(text("SELECT 1"))
        banco = "ok"
    except Exception:
        logger.exception("Banco indisponível")
        banco = "indisponivel"
    return {"status": "ok", "banco": banco}
