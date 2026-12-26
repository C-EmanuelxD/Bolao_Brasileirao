"""Contrato com o fornecedor de resultados.

Os módulos só conhecem os tipos deste arquivo. Para trocar de fornecedor, basta
escrever outra classe que atenda a FonteResultados.
"""

from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from typing import Protocol


class EstadoJogo(StrEnum):
    AGENDADO = "agendado"
    AO_VIVO = "ao_vivo"
    INTERVALO = "intervalo"
    INTERROMPIDO = "interrompido"
    ENCERRADO = "encerrado"
    ADIADO = "adiado"
    CANCELADO = "cancelado"


# A bola rolando ou o intervalo: o jogo está acontecendo.
EM_JOGO = (EstadoJogo.AO_VIVO, EstadoJogo.INTERVALO)
COM_PLACAR = (*EM_JOGO, EstadoJogo.INTERROMPIDO, EstadoJogo.ENCERRADO)


class Zona(StrEnum):
    """Vaga do clube na classificação. Só aparece na tela, não vale pontos."""

    LIBERTADORES = "libertadores"
    PRE_LIBERTADORES = "pre_libertadores"
    SUL_AMERICANA = "sul_americana"
    REBAIXAMENTO = "rebaixamento"
    NENHUMA = "nenhuma"


class FonteIndisponivel(Exception):
    """O fornecedor falhou ou devolveu dados que não podem ser usados."""


@dataclass(frozen=True, slots=True)
class ClubeExterno:
    id: str
    nome: str
    escudo: str | None


@dataclass(frozen=True, slots=True)
class JogoExterno:
    id: str
    rodada: int
    mandante: ClubeExterno
    visitante: ClubeExterno
    inicio: datetime | None
    # None quando o fornecedor manda um status desconhecido ou incoerente.
    estado: EstadoJogo | None
    periodo: str | None
    minuto: str | None
    gols_mandante: int | None
    gols_visitante: int | None
    estadio: str | None
    # Quando o fornecedor atualizou este dado. Respostas em cache podem vir atrasadas.
    atualizado_em: datetime | None


@dataclass(frozen=True, slots=True)
class LinhaClassificacao:
    clube_id: str
    posicao: int
    pontos: int
    jogos: int
    vitorias: int
    empates: int
    derrotas: int
    gols_pro: int
    gols_contra: int
    zona: Zona = Zona.NENHUMA


class FonteResultados(Protocol):
    cota_restante: int | None

    def jogos_da_temporada(self) -> list[JogoExterno]: ...

    def jogos_entre(self, inicio: date, fim: date) -> list[JogoExterno]: ...

    def classificacao(self) -> list[LinhaClassificacao]: ...
