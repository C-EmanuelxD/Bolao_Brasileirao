import asyncio
import hashlib
import hmac
import time

import pytest

from app.core.config import Settings, settings
from app.modules.sincronizacao.eventos import Eventos

EXECUTAR = "/api/sincronizacao/executar"
WEBHOOK = "/api/webhooks/goal-api"
TOKEN = {"X-Agendador-Token": "token-teste"}
CORPO = b'{"event": "goal.scored"}'


def assinar(
    corpo: bytes = CORPO, momento: float | None = None, segredo: str = "segredo-teste"
):
    t = str(int(momento or time.time()))
    v1 = hmac.new(
        segredo.encode(), t.encode() + b"." + corpo, hashlib.sha256
    ).hexdigest()
    return {"X-Goal-Signature": f"t={t},v1={v1}"}


def test_fluxo_de_leitura(cliente, criar_conta, entrar):
    criar_conta()
    cliente.headers.update(entrar())
    assert cliente.get("/api/rodadas/atual").status_code == 404
    assert cliente.post(EXECUTAR, headers=TOKEN).status_code == 202

    [jogo] = cliente.get("/api/jogos", params={"rodada": 1}).json()
    assert jogo["mandante"]["nome"] == "Clube 2"
    assert cliente.get("/api/jogos", params={"rodada": 2}).json() == []
    assert cliente.get("/api/jogos", params={"rodada": 39}).status_code == 422
    assert cliente.get("/api/jogos", params={"estado": "encerrado"}).json() == []
    assert cliente.get(f"/api/jogos/{jogo['id']}").json()["historico"] == []
    assert cliente.get("/api/jogos/999").status_code == 404
    assert cliente.get("/api/jogos/adiados").json() == []
    assert len(cliente.get("/api/clubes").json()) == 2
    assert cliente.get("/api/classificacao").json()[0]["saldo_gols"] == 1
    rodada = cliente.get("/api/rodadas/atual").json()
    assert (rodada["total_jogos"], rodada["jogos_concluidos"], rodada["parcial"]) == (
        1,
        0,
        True,
    )
    situacao = cliente.get("/api/sincronizacao").json()
    assert (situacao["funcionando"], situacao["cota_restante"]) == (True, 900)


@pytest.mark.parametrize("cabecalho", [{}, {"X-Agendador-Token": "errado"}])
def test_agendador_exige_token(cliente, fonte, cabecalho):
    assert cliente.post(EXECUTAR, headers=cabecalho).status_code == 401
    assert fonte.chamadas == []


def test_webhook_valido_atualiza_os_jogos(cliente, fonte):
    assert cliente.post(WEBHOOK, content=CORPO, headers=assinar()).status_code == 200
    assert fonte.chamadas[0] == "tabela"  # banco vazio: importa tudo primeiro
    cliente.post(WEBHOOK, content=CORPO, headers=assinar())
    assert fonte.chamadas[-1] == "ao_vivo"


@pytest.mark.parametrize(
    "cabecalho",
    [
        {},
        {"X-Goal-Signature": "lixo"},
        {"X-Goal-Signature": "t=abc,v1=abc"},
        assinar(corpo=b"outro corpo"),
        assinar(segredo="outro segredo"),
        assinar(momento=time.time() - 3600),
    ],
)
def test_webhook_recusa_assinatura_ruim(cliente, fonte, cabecalho):
    assert cliente.post(WEBHOOK, content=CORPO, headers=cabecalho).status_code == 401
    assert fonte.chamadas == []


def test_webhook_recusa_corpo_grande(cliente):
    assert (
        cliente.post(WEBHOOK, content=b"x" * 300_000, headers=assinar()).status_code
        == 413
    )


def test_sem_segredos_configurados_as_rotas_ficam_fechadas(cliente, monkeypatch):
    monkeypatch.setattr(settings, "goal_webhook_secret", "")
    monkeypatch.setattr(settings, "agendador_token", "")
    assert (
        cliente.post(WEBHOOK, content=CORPO, headers=assinar(segredo="")).status_code
        == 503
    )
    assert cliente.post(EXECUTAR, headers={"X-Agendador-Token": ""}).status_code == 503


def test_eventos_entrega_mensagem_e_libera_a_conexao():
    async def cenario():
        canal = Eventos()
        fluxo = canal.assinar()
        assert await anext(fluxo) == ": conectado\n\n"
        await asyncio.to_thread(canal.publicar, {"tipo": "jogos_atualizados"})
        assert await anext(fluxo) == 'data: {"tipo": "jogos_atualizados"}\n\n'
        await fluxo.aclose()
        assert canal._filas == {}

    asyncio.run(cenario())


def test_url_do_banco_recebe_o_driver():
    url = Settings(database_url="postgres://u:s@host/db").database_url
    assert url == "postgresql+psycopg://u:s@host/db"
