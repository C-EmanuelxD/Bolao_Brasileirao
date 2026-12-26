from datetime import UTC, date, datetime

import httpx
import pytest

from app.services.resultados.base import EstadoJogo, FonteIndisponivel, Zona
from app.services.resultados.goal_api import (
    GoalApi,
    converter_jogo,
    converter_zona,
    periodo_da_temporada,
)

DIA = date(2027, 1, 27)


def item(numero: int = 1, **mudancas) -> dict:
    return {
        "id": f"j{numero}",
        "leagueYear": "2027",
        "kickoffUtc": "2027-01-27T21:00:00.000Z",
        "updatedAt": "2026-12-25T22:00:00.000Z",
        "matchStatus": "SCHEDULED",
        "matchPeriod": "NOT_STARTED",
        "matchMinute": "Not Started",
        "matchRound": "1",
        "matchStadium": "Arena",
        "homeTeamId": "a",
        "homeTeamName": "Gremio",
        "homeTeamScore": None,
        "homeTeam": {"id": "a", "name": "Grêmio", "badge": "https://exemplo/a.jpg"},
        "awayTeamId": "b",
        "awayTeamName": "Bahia",
        "awayTeamScore": None,
        "awayTeam": None,
    } | mudancas


def api(responder) -> GoalApi:
    cliente = httpx.Client(
        base_url="https://teste/v1", transport=httpx.MockTransport(responder)
    )
    return GoalApi(cliente, "liga", "2027")


def paginas(itens: list[dict], falhar_em: int | None = None, total: int | None = None):
    def responder(requisicao: httpx.Request) -> httpx.Response:
        inicio = int(requisicao.url.params["offset"])
        if falhar_em == inicio:
            return httpx.Response(500)
        parte = itens[inicio : inicio + 100]
        paginacao = {"total": total or len(itens), "hasMore": inicio + 100 < len(itens)}
        return httpx.Response(
            200,
            json={"success": True, "data": parte, "pagination": paginacao},
            headers={"x-ratelimit-remaining": "987"},
        )

    return responder


def test_percorre_todas_as_paginas_e_le_a_cota():
    fonte = api(paginas([item(n) for n in range(380)]))
    assert len(fonte.jogos_da_temporada()) == 380
    assert fonte.cota_restante == 987


def test_ignora_jogos_de_outra_temporada():
    fonte = api(paginas([item(1), item(2, leagueYear="2028")]))
    assert [j.id for j in fonte.jogos_entre(DIA, DIA)] == ["j1"]


def test_falha_no_meio_nao_devolve_lista_parcial():
    with pytest.raises(FonteIndisponivel, match="500"):
        api(paginas([item(n) for n in range(250)], falhar_em=200)).jogos_da_temporada()


def test_lista_menor_que_o_total_e_recusada():
    with pytest.raises(FonteIndisponivel, match="incompleta"):
        api(paginas([item()], total=2)).jogos_da_temporada()


def test_temporada_vazia_e_recusada():
    with pytest.raises(FonteIndisponivel, match="Nenhum jogo"):
        api(paginas([])).jogos_da_temporada()


def test_erro_de_rede_e_resposta_invalida():
    def sem_rede(requisicao):
        raise httpx.ConnectTimeout("tempo esgotado")

    for responder in (sem_rede, lambda r: httpx.Response(200, text="<html>")):
        with pytest.raises(FonteIndisponivel):
            api(responder).classificacao()


def test_periodo_da_temporada():
    assert periodo_da_temporada("2027") == (date(2027, 1, 1), date(2028, 2, 28))
    assert periodo_da_temporada("2026/2027") == (date(2026, 7, 1), date(2027, 7, 31))


def test_converte_campos():
    jogo = converter_jogo(item())
    assert jogo.inicio == datetime(2027, 1, 27, 21, tzinfo=UTC)
    assert (jogo.mandante.nome, jogo.visitante.nome) == ("Grêmio", "Bahia")
    assert jogo.gols_mandante is None
    assert jogo.minuto is None
    assert jogo.atualizado_em == datetime(2026, 12, 25, 22, tzinfo=UTC)


@pytest.mark.parametrize(
    ("status", "periodo", "esperado"),
    [
        ("SCHEDULED", "NOT_STARTED", EstadoJogo.AGENDADO),
        ("LIVE", "FIRST_HALF", EstadoJogo.AO_VIVO),
        ("HALF_TIME", "HALF_TIME", EstadoJogo.INTERVALO),
        ("FINISHED", "FINISHED", EstadoJogo.ENCERRADO),
        ("POSTPONED", "NOT_STARTED", EstadoJogo.ADIADO),
        ("CANCELLED", "NOT_STARTED", EstadoJogo.CANCELADO),
        ("SUSPENDED", "SECOND_HALF", EstadoJogo.INTERROMPIDO),
        ("ABANDONED", "FIRST_HALF", EstadoJogo.INTERROMPIDO),
        ("ABANDONED", "NOT_STARTED", EstadoJogo.ADIADO),
        ("ALGO_NOVO", "NOT_STARTED", None),
    ],
)
def test_converte_estados(status, periodo, esperado):
    dados = item(
        matchStatus=status, matchPeriod=periodo, homeTeamScore="0", awayTeamScore="2"
    )
    assert converter_jogo(dados).estado is esperado


def test_encerrado_sem_placar_nao_e_aceito_como_encerrado():
    assert converter_jogo(item(matchStatus="FINISHED")).estado is None


@pytest.mark.parametrize(
    ("texto", "esperada"),
    [
        ("Promotion - Copa Libertadores (Group Stage)", Zona.LIBERTADORES),
        ("Promotion - Copa Libertadores (Qualification)", Zona.PRE_LIBERTADORES),
        ("Promotion - Copa Sudamericana (Group Stage)", Zona.SUL_AMERICANA),
        ("Relegation - Serie B", Zona.REBAIXAMENTO),
        ("Outra coisa", Zona.NENHUMA),
        (None, Zona.NENHUMA),
    ],
)
def test_converte_zona(texto, esperada):
    assert converter_zona(texto) is esperada
