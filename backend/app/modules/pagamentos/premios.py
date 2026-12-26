"""Divisão do dinheiro, sem banco e em centavos inteiros."""

from collections.abc import Collection, Iterable
from itertools import groupby
from typing import NamedTuple

from app.modules.ranking.calculo import Linha


class Divisao(NamedTuple):
    arrecadado: int
    taxa: int
    # 1º, 2º e 3º lugares.
    premios: tuple[int, int, int]


def dividir(arrecadado: int, taxa: int, rateio: tuple[int, int, int]) -> Divisao:
    """RN09. A sobra do arredondamento fica com o 1º lugar."""
    valor_taxa = arrecadado * taxa // 100
    liquido = arrecadado - valor_taxa
    segundo, terceiro = (liquido * parte // 100 for parte in rateio[1:])
    return Divisao(
        arrecadado, valor_taxa, (liquido - segundo - terceiro, segundo, terceiro)
    )


def premiar(
    ordem: Iterable[Linha], pagantes: Collection[int], premios: tuple[int, int, int]
) -> dict[int, int]:
    """Quanto cada pessoa recebe. Recebe as linhas já na ordem do ranking.

    Quem não pagou é pulado, e o prêmio passa ao próximo que pagou. Empatados
    dividem a soma dos prêmios das posições que ocupam (RN08).
    """
    concorrem = (linha for linha in ordem if linha.usuario_id in pagantes)
    recebem: dict[int, int] = {}
    lugar = 0
    for _, empatados in groupby(concorrem, key=lambda linha: linha.posicao):
        grupo = list(empatados)
        cada, sobra = divmod(sum(premios[lugar : lugar + len(grupo)]), len(grupo))
        for n, linha in enumerate(grupo):
            # Centavos que não dividem por igual vão um a um, na ordem da lista.
            if valor := cada + (n < sobra):
                recebem[linha.usuario_id] = valor
        lugar += len(grupo)
    return recebem
