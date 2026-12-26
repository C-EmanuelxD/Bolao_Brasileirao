from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.modules.bolao.pontuacao import Faixa

Pontos = Annotated[int, Field(ge=1, le=100)]
Percentual = Annotated[int, Field(ge=0, le=100)]


class Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FaixasEntrada(Entrada):
    """Todos os campos são obrigatórios. Nulo desliga a faixa."""

    placar_exato: Pontos | None
    vencedor_e_saldo: Pontos | None
    vencedor_e_gols: Pontos | None
    resultado: Pontos | None
    gols_de_um_time: Pontos | None


class RegrasEntrada(FaixasEntrada):
    bonus_campeao: Annotated[int, Field(ge=1, le=1000)] | None
    inscricao_centavos: Annotated[int, Field(ge=1, le=10_000_000)] | None
    premio_primeiro: Percentual
    premio_segundo: Percentual
    premio_terceiro: Percentual
    taxa: Percentual


class PrazoPagamentoEntrada(Entrada):
    # Obrigatório. Nulo é "sem limite".
    rodada: Annotated[int, Field(ge=1, le=38)] | None


class RegrasSaida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    placar_exato: int | None
    vencedor_e_saldo: int | None
    vencedor_e_gols: int | None
    resultado: int | None
    gols_de_um_time: int | None
    bonus_campeao: int | None
    inscricao_centavos: int | None
    premio_primeiro: int
    premio_segundo: int
    premio_terceiro: int
    taxa: int
    # Nulo é "sem limite". Pode mudar mesmo com as regras travadas.
    rodada_limite_pagamento: int | None
    # Primeiro jogo da rodada limite.
    pagamento_ate: datetime | None
    # Nulo enquanto valem as regras de fábrica.
    atualizado_em: datetime | None
    travado: bool
    trava_em: datetime | None


class ExemploSaida(BaseModel):
    palpite: tuple[int, int]
    placar: tuple[int, int]
    faixa: Faixa | None
    pontos: int
