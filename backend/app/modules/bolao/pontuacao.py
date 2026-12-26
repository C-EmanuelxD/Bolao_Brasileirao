"""Conta de pontos de um palpite. É a única do sistema: a simulação e o ranking usam esta."""

from collections.abc import Mapping
from enum import StrEnum
from typing import NamedTuple


class Faixa(StrEnum):
    """Da mais difícil à mais fácil. Nenhuma pode valer mais que a anterior (RN22)."""

    PLACAR_EXATO = "placar_exato"
    VENCEDOR_E_SALDO = "vencedor_e_saldo"
    VENCEDOR_E_GOLS = "vencedor_e_gols"
    RESULTADO = "resultado"
    GOLS_DE_UM_TIME = "gols_de_um_time"


class Placar(NamedTuple):
    mandante: int
    visitante: int


def acertou_resultado(palpite: Placar, placar: Placar) -> bool:
    """Acertou quem venceu, ou que houve empate."""
    return _vencedor(palpite) == _vencedor(placar)


def pontuar(
    faixas: Mapping[Faixa, int | None], palpite: Placar, placar: Placar
) -> tuple[Faixa | None, int]:
    """Primeira faixa ligada que se aplica e os pontos dela. Faixa None está desligada."""
    for faixa in Faixa:
        pontos = faixas.get(faixa)
        if pontos is not None and _atende(faixa, palpite, placar):
            return faixa, pontos
    return None, 0


def _atende(faixa: Faixa, palpite: Placar, placar: Placar) -> bool:
    gols_de_um = (
        palpite.mandante == placar.mandante or palpite.visitante == placar.visitante
    )
    # As duas faixas de "vencedor" não valem para empate: nele, ninguém vence.
    acertou_vencedor = acertou_resultado(palpite, placar) and _vencedor(placar) != 0
    match faixa:
        case Faixa.PLACAR_EXATO:
            return palpite == placar
        case Faixa.VENCEDOR_E_SALDO:
            return acertou_vencedor and _saldo(palpite) == _saldo(placar)
        case Faixa.VENCEDOR_E_GOLS:
            return acertou_vencedor and gols_de_um
        case Faixa.RESULTADO:
            return acertou_resultado(palpite, placar)
        case Faixa.GOLS_DE_UM_TIME:
            return gols_de_um


def _saldo(placar: Placar) -> int:
    return placar.mandante - placar.visitante


def _vencedor(placar: Placar) -> int:
    """1 para o mandante, -1 para o visitante e 0 para empate."""
    saldo = _saldo(placar)
    return (saldo > 0) - (saldo < 0)
