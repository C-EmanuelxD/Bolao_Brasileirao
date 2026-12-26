"""Cliente da Goal API (https://goal-api.com/documentation)."""

import logging
from datetime import date, datetime
from functools import lru_cache
from typing import Any

import httpx

from app.core.config import settings
from app.services.resultados.base import (
    ClubeExterno,
    EstadoJogo,
    FonteIndisponivel,
    JogoExterno,
    LinhaClassificacao,
    Zona,
)

logger = logging.getLogger(__name__)

POR_PAGINA = 100  # máximo aceito pela API
MAX_PAGINAS = 20

ESTADOS = {
    "SCHEDULED": EstadoJogo.AGENDADO,
    "LIVE": EstadoJogo.AO_VIVO,
    "HALF_TIME": EstadoJogo.INTERVALO,
    "FINISHED": EstadoJogo.ENCERRADO,
    "POSTPONED": EstadoJogo.ADIADO,
    "CANCELLED": EstadoJogo.CANCELADO,
}


class GoalApi:
    def __init__(self, cliente: httpx.Client, liga_id: str, temporada: str) -> None:
        self._cliente = cliente
        self._liga_id = liga_id
        self._temporada = temporada
        self.cota_restante: int | None = None

    def jogos_da_temporada(self) -> list[JogoExterno]:
        jogos = self.jogos_entre(*periodo_da_temporada(self._temporada))
        if not jogos:
            raise FonteIndisponivel(
                f"Nenhum jogo devolvido para a temporada {self._temporada}"
            )
        return jogos

    def jogos_entre(self, inicio: date, fim: date) -> list[JogoExterno]:
        itens: dict[str, dict[str, Any]] = {}
        for pagina in range(MAX_PAGINAS):
            corpo = self._get(
                "/fixtures",
                {
                    "leagueId": self._liga_id,
                    "from": inicio.isoformat(),
                    "to": fim.isoformat(),
                    "limit": POR_PAGINA,
                    "offset": pagina * POR_PAGINA,
                },
            )
            try:
                itens.update({item["id"]: item for item in corpo["data"]})
                total, ha_mais = (
                    corpo["pagination"]["total"],
                    corpo["pagination"]["hasMore"],
                )
            except (KeyError, TypeError) as erro:
                raise FonteIndisponivel(
                    "Lista de jogos em formato inesperado"
                ) from erro
            if not ha_mais:
                break
        logger.info("%s jogos recebidos, origem: %s", len(itens), corpo.get("source"))
        if len(itens) != total:
            raise FonteIndisponivel(f"Lista incompleta: {len(itens)} de {total} jogos")

        return [
            converter_jogo(i)
            for i in itens.values()
            if i.get("leagueYear") == self._temporada
        ]

    def classificacao(self) -> list[LinhaClassificacao]:
        corpo = self._get(f"/leagues/{self._liga_id}/standings")
        try:
            return [
                LinhaClassificacao(
                    clube_id=linha["teamId"],
                    posicao=int(linha["overallLeaguePosition"]),
                    pontos=int(linha["overallLeaguePTS"]),
                    jogos=int(linha["overallLeaguePlayed"]),
                    vitorias=int(linha["overallLeagueW"]),
                    empates=int(linha["overallLeagueD"]),
                    derrotas=int(linha["overallLeagueL"]),
                    gols_pro=int(linha["overallLeagueGF"]),
                    gols_contra=int(linha["overallLeagueGA"]),
                    zona=converter_zona(linha.get("overallPromotion")),
                )
                for linha in corpo["data"]
            ]
        except (KeyError, TypeError, ValueError) as erro:
            raise FonteIndisponivel("Classificação em formato inesperado") from erro

    def _get(
        self, caminho: str, parametros: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        try:
            resposta = self._cliente.get(caminho, params=parametros)
        except httpx.HTTPError as erro:
            raise FonteIndisponivel(
                f"Sem resposta da Goal API: {type(erro).__name__}"
            ) from erro

        cota = resposta.headers.get("x-ratelimit-remaining", "")
        if cota.isdigit():
            self.cota_restante = int(cota)
        if resposta.status_code != 200:
            raise FonteIndisponivel(
                f"Goal API respondeu {resposta.status_code} em {caminho}"
            )
        try:
            corpo = resposta.json()
        except ValueError as erro:
            raise FonteIndisponivel(
                "Goal API devolveu uma resposta que não é JSON"
            ) from erro
        if not isinstance(corpo, dict) or corpo.get("success") is not True:
            raise FonteIndisponivel(f"Goal API não confirmou sucesso em {caminho}")
        return corpo


def periodo_da_temporada(temporada: str) -> tuple[date, date]:
    """Datas de busca, com margem para jogos adiados para depois do fim previsto."""
    primeiro, _, segundo = temporada.partition("/")
    if segundo:
        return date(int(primeiro), 7, 1), date(int(segundo), 7, 31)
    return date(int(primeiro), 1, 1), date(int(primeiro) + 1, 2, 28)


def converter_jogo(item: dict[str, Any]) -> JogoExterno:
    try:
        inicio, atualizado = item.get("kickoffUtc"), item.get("updatedAt")
        periodo = item.get("matchPeriod")
        gols_mandante = _inteiro(item.get("homeTeamScore"))
        gols_visitante = _inteiro(item.get("awayTeamScore"))
        return JogoExterno(
            id=item["id"],
            rodada=int(item["matchRound"]),
            mandante=_clube(item, "home"),
            visitante=_clube(item, "away"),
            inicio=datetime.fromisoformat(inicio) if inicio else None,
            estado=_estado(item, gols_mandante, gols_visitante),
            periodo=periodo,
            # Antes do jogo a API alterna entre "" e "Not Started".
            minuto=None
            if periodo == "NOT_STARTED"
            else item.get("matchMinute") or None,
            gols_mandante=gols_mandante,
            gols_visitante=gols_visitante,
            estadio=item.get("matchStadium") or None,
            atualizado_em=datetime.fromisoformat(atualizado) if atualizado else None,
        )
    except (KeyError, TypeError, ValueError) as erro:
        raise FonteIndisponivel(
            f"Jogo {item.get('id')} em formato inesperado"
        ) from erro


def _estado(
    item: dict[str, Any], mandante: int | None, visitante: int | None
) -> EstadoJogo | None:
    status = item.get("matchStatus")
    if status in ("SUSPENDED", "ABANDONED"):
        comecou = item.get("matchPeriod") not in (None, "NOT_STARTED")
        return EstadoJogo.INTERROMPIDO if comecou else EstadoJogo.ADIADO
    estado = ESTADOS.get(status)
    if estado is None:
        logger.warning("Jogo %s com status desconhecido: %r", item.get("id"), status)
    if estado is EstadoJogo.ENCERRADO and (mandante is None or visitante is None):
        logger.warning("Jogo %s encerrado sem placar", item.get("id"))
        return None
    return estado


def _clube(item: dict[str, Any], lado: str) -> ClubeExterno:
    # O objeto aninhado traz o nome com acentos; os campos soltos, não.
    detalhe = item.get(f"{lado}Team") or {}
    return ClubeExterno(
        id=item[f"{lado}TeamId"],
        nome=detalhe.get("name") or item[f"{lado}TeamName"],
        escudo=detalhe.get("badge") or None,
    )


def converter_zona(texto: str | None) -> Zona:
    """Ex.: "Promotion - Copa Libertadores (Qualification)" é a pré-Libertadores."""
    if not texto:
        return Zona.NENHUMA
    minusculo = texto.lower()
    if "libertadores" in minusculo:
        previa = "qualification" in minusculo
        return Zona.PRE_LIBERTADORES if previa else Zona.LIBERTADORES
    if "sudamericana" in minusculo:
        return Zona.SUL_AMERICANA
    if "relegation" in minusculo:
        return Zona.REBAIXAMENTO
    logger.warning("Zona desconhecida: %r", texto)
    return Zona.NENHUMA


def _inteiro(valor: Any) -> int | None:
    return None if valor in (None, "") else int(valor)


@lru_cache
def _cliente_http() -> httpx.Client:
    return httpx.Client(
        base_url=settings.goal_api_url,
        headers={"Authorization": f"Bearer {settings.api_key_goal}"},
        timeout=15,
    )


def obter_fonte() -> GoalApi:
    return GoalApi(_cliente_http(), settings.goal_liga_id, settings.temporada)
