"""Conta do ranking, sem banco: a mesma entrada dá sempre o mesmo resultado (RNF07)."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from enum import StrEnum
from typing import NamedTuple

from app.modules.bolao.pontuacao import Faixa, Placar, acertou_resultado, pontuar
from app.services.resultados.base import EstadoJogo


class SituacaoPontos(StrEnum):
    DEFINITIVO = "definitivo"
    PROVISORIO = "provisorio"
    A_DISPUTAR = "a_disputar"
    SEM_PONTOS = "sem_pontos"  # jogo cancelado: ninguém pontua


SITUACOES = {
    EstadoJogo.ENCERRADO: SituacaoPontos.DEFINITIVO,
    EstadoJogo.AO_VIVO: SituacaoPontos.PROVISORIO,
    EstadoJogo.INTERVALO: SituacaoPontos.PROVISORIO,
    EstadoJogo.INTERROMPIDO: SituacaoPontos.PROVISORIO,
    EstadoJogo.AGENDADO: SituacaoPontos.A_DISPUTAR,
    EstadoJogo.ADIADO: SituacaoPontos.A_DISPUTAR,
    EstadoJogo.CANCELADO: SituacaoPontos.SEM_PONTOS,
}


@dataclass(frozen=True, slots=True)
class JogoCalculo:
    id: int
    rodada: int
    estado: EstadoJogo
    gols_mandante: int | None
    gols_visitante: int | None

    @property
    def situacao(self) -> SituacaoPontos:
        return SITUACOES[self.estado]

    @property
    def placar(self) -> Placar | None:
        """Só existe quando vale pontos."""
        pontua = (SituacaoPontos.DEFINITIVO, SituacaoPontos.PROVISORIO)
        if self.situacao not in pontua or None in (
            self.gols_mandante,
            self.gols_visitante,
        ):
            return None
        return Placar(self.gols_mandante, self.gols_visitante)


class PalpiteCalculo(NamedTuple):
    usuario_id: int
    jogo_id: int
    gols_mandante: int
    gols_visitante: int


class Avaliacao(NamedTuple):
    situacao: SituacaoPontos
    faixa: Faixa | None
    # None enquanto não há pontos: "a disputar" nunca aparece como zero.
    pontos: int | None


def avaliar(
    faixas: Mapping[Faixa, int | None], jogo: JogoCalculo, palpite: Placar | None
) -> Avaliacao:
    """Pontos de um palpite em um jogo. Quem não palpitou recebe zero."""
    if jogo.placar is None:
        return Avaliacao(jogo.situacao, None, None)
    if palpite is None:
        return Avaliacao(jogo.situacao, None, 0)
    return Avaliacao(jogo.situacao, *pontuar(faixas, palpite, jogo.placar))


# Soma por pessoa e rodada


@dataclass(slots=True)
class Parcela:
    pontos: int = 0
    exatos: int = 0
    certos: int = 0

    def somar(self, outra: "Parcela") -> None:
        self.pontos += outra.pontos
        self.exatos += outra.exatos
        self.certos += outra.certos


@dataclass(slots=True)
class Soma:
    definitiva: Parcela
    provisoria: Parcela

    @classmethod
    def vazia(cls) -> "Soma":
        return cls(Parcela(), Parcela())

    def somar(self, outra: "Soma") -> None:
        self.definitiva.somar(outra.definitiva)
        self.provisoria.somar(outra.provisoria)


# Pontos de cada pessoa em cada rodada.
Tabela = dict[int, dict[int, Soma]]


def somar_palpites(
    faixas: Mapping[Faixa, int | None],
    jogos: Mapping[int, JogoCalculo],
    palpites: Iterable[PalpiteCalculo],
) -> Tabela:
    # O jogo já resolvido uma vez, em vez de uma vez por palpite.
    valendo = {
        j.id: (j.rodada, j.placar, j.situacao is SituacaoPontos.DEFINITIVO)
        for j in jogos.values()
        if j.placar is not None
    }
    # Muitos palpites se repetem: cada par de placares é calculado uma vez.
    conhecidas: dict[tuple[Placar, Placar], Parcela] = {}
    tabela: Tabela = {}
    for usuario_id, jogo_id, mandante, visitante in palpites:
        if jogo_id not in valendo:
            continue
        rodada, placar, definitivo = valendo[jogo_id]
        chave = (Placar(mandante, visitante), placar)
        parcela = conhecidas.get(chave)
        if parcela is None:
            parcela = conhecidas[chave] = _parcela(faixas, *chave)
        rodadas = tabela.setdefault(usuario_id, {})
        soma = rodadas.get(rodada)
        if soma is None:
            soma = rodadas[rodada] = Soma.vazia()
        (soma.definitiva if definitivo else soma.provisoria).somar(parcela)
    return tabela


def _parcela(
    faixas: Mapping[Faixa, int | None], palpite: Placar, placar: Placar
) -> Parcela:
    """Exatos e certos vêm do placar, mesmo com a faixa desligada."""
    exato = palpite == placar
    certo = not exato and acertou_resultado(palpite, placar)
    return Parcela(pontuar(faixas, palpite, placar)[1], int(exato), int(certo))


# Ordem


@dataclass(frozen=True, slots=True)
class Linha:
    usuario_id: int
    posicao: int
    definitivos: int
    provisorios: int
    bonus_campeao: int
    exatos: int
    certos: int

    @property
    def total(self) -> int:
        return self.definitivos + self.provisorios + self.bonus_campeao


def classificar(
    nomes: Mapping[int, str],
    somas: Mapping[int, Soma],
    acertaram_campeao: frozenset[int] = frozenset(),
    bonus: int = 0,
    so_definitivos: bool = False,
) -> list[Linha]:
    """Total, exatos, certos e campeão (RN07). Empate total repete a posição (RN08)."""
    linhas = []
    for usuario_id in nomes:
        soma = somas.get(usuario_id) or Soma.vazia()
        provisoria = Parcela() if so_definitivos else soma.provisoria
        linhas.append(
            Linha(
                usuario_id=usuario_id,
                posicao=0,
                definitivos=soma.definitiva.pontos,
                provisorios=provisoria.pontos,
                bonus_campeao=bonus if usuario_id in acertaram_campeao else 0,
                exatos=soma.definitiva.exatos + provisoria.exatos,
                certos=soma.definitiva.certos + provisoria.certos,
            )
        )

    def criterios(linha: Linha) -> tuple[int, int, int, bool]:
        campeao = linha.usuario_id in acertaram_campeao
        return linha.total, linha.exatos, linha.certos, campeao

    # O nome só arruma a lista entre empatados. Não muda a posição.
    linhas.sort(key=lambda x: (nomes[x.usuario_id].casefold(), x.usuario_id))
    linhas.sort(key=criterios, reverse=True)
    ordenadas: list[Linha] = []
    for lugar, linha in enumerate(linhas, 1):
        empatou = ordenadas and criterios(ordenadas[-1]) == criterios(linha)
        posicao = ordenadas[-1].posicao if empatou else lugar
        ordenadas.append(replace(linha, posicao=posicao))
    return ordenadas
