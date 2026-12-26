from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.services.resultados.base import COM_PLACAR, EstadoJogo, Zona


class EstadoExibido(StrEnum):
    """Estados do documento de requisitos. "atrasado" é calculado na leitura."""

    AGENDADO = "agendado"
    ATRASADO = "atrasado"
    AO_VIVO = "ao_vivo"
    INTERVALO = "intervalo"
    INTERROMPIDO = "interrompido"
    ENCERRADO = "encerrado"
    ADIADO = "adiado"
    CANCELADO = "cancelado"


class Esquema(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ClubeSaida(Esquema):
    id: int
    nome: str
    escudo: str | None


class JogoSaida(Esquema):
    id: int
    rodada: int
    mandante: ClubeSaida
    visitante: ClubeSaida
    inicio: datetime | None
    prazo_palpite: datetime | None
    palpite_aberto: bool
    estado: EstadoExibido
    periodo: str | None
    minuto: str | None
    gols_mandante: int | None
    gols_visitante: int | None
    estadio: str | None
    foi_adiado: bool
    cancelamento_pendente: bool
    # O administrador corrigiu, e o fornecedor não sobrescreve.
    corrigido: bool
    atualizado_em: datetime


class HistoricoSaida(Esquema):
    inicio_anterior: datetime | None
    inicio_novo: datetime | None
    estado_anterior: EstadoJogo
    estado_novo: EstadoJogo
    registrado_em: datetime


class JogoDetalhe(JogoSaida):
    historico: list[HistoricoSaida]


class RodadaSaida(BaseModel):
    rodada: int
    total_jogos: int
    jogos_concluidos: int
    parcial: bool
    jogos: list[JogoSaida]


class ClassificacaoSaida(Esquema):
    posicao: int
    clube: ClubeSaida
    pontos: int
    jogos: int
    vitorias: int
    empates: int
    derrotas: int
    gols_pro: int
    gols_contra: int
    saldo_gols: int
    # None enquanto o campeonato não teve jogos: a ordem ainda não diz nada.
    zona: Zona | None
    zona_corrigida: bool
    atualizado_em: datetime


class ZonaEntrada(BaseModel):
    """zona nula volta a seguir o que o fornecedor informa."""

    zona: Zona | None


Motivo = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)
]
Gols = Annotated[int, Field(ge=0, le=99)]


class PreviaEntrada(BaseModel):
    """Gols só nos estados com placar. Início só em agendado e adiado."""

    model_config = ConfigDict(extra="forbid")

    estado: EstadoJogo
    gols_mandante: Gols | None = None
    gols_visitante: Gols | None = None
    # Em adiado, nulo é "data a definir". Em agendado, nulo mantém a data.
    inicio: AwareDatetime | None = None

    @model_validator(mode="after")
    def campos_do_estado(self) -> Self:
        gols = (self.gols_mandante, self.gols_visitante)
        if self.estado in COM_PLACAR and None in gols:
            raise ValueError("Informe os gols dos dois times")
        if self.estado not in COM_PLACAR and gols != (None, None):
            raise ValueError("Este estado não tem placar")
        com_data = (EstadoJogo.AGENDADO, EstadoJogo.ADIADO)
        if self.inicio is not None and self.estado not in com_data:
            raise ValueError("A data só muda em jogo agendado ou adiado")
        return self


class CorrecaoEntrada(PreviaEntrada):
    motivo: Motivo


class DesfazerEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    motivo: Motivo


class MotivoPendencia(StrEnum):
    CANCELAMENTO_A_CONFIRMAR = "cancelamento_a_confirmar"
    DIVERGENCIA = "divergencia"


class FonteSaida(BaseModel):
    """O que o fornecedor diz sobre o jogo."""

    estado: EstadoJogo
    inicio: datetime | None
    gols_mandante: int | None
    gols_visitante: int | None


class PendenciaSaida(BaseModel):
    motivo: MotivoPendencia
    jogo: JogoSaida
    fonte: FonteSaida
