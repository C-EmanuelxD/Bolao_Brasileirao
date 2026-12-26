from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel

from app.modules.bolao.pontuacao import Faixa
from app.modules.jogos.schemas import JogoSaida
from app.modules.palpites.schemas import PessoaSaida
from app.modules.ranking.calculo import SituacaoPontos


class Visao(StrEnum):
    AGORA = "agora"
    DEFINITIVO = "definitivo"


class Andamento(BaseModel):
    total: int
    # Encerrados ou cancelados.
    concluidos: int
    # Ao vivo ou interrompidos: valem pontos provisórios.
    em_andamento: int
    por_comecar: int
    parcial: bool


class LinhaSaida(BaseModel):
    posicao: int
    # Sem os pontos provisórios. A diferença mostra quem subiu ou caiu.
    posicao_definitiva: int
    pessoa: PessoaSaida
    definitivos: int
    provisorios: int
    bonus_campeao: int
    total: int
    exatos: int
    certos: int
    # Só no geral com provisórios, e só para quem pagou e receberia prêmio hoje.
    # Com o resultado publicado, é o prêmio final e aparece nas duas visões.
    premio_centavos: int | None


class RankingSaida(BaseModel):
    agora: datetime
    rodada: int | None
    visao: Visao
    andamento: Andamento
    # As posições ainda podem mudar com os jogos em andamento.
    provisorio: bool
    # O que ainda se pode somar nos jogos por começar, sem o bônus.
    maximo_a_somar: int
    bonus_a_disputar: int
    # Quando o resultado final foi publicado. Nulo até lá.
    homologado_em: datetime | None
    linhas: list[LinhaSaida]


class RodadaDaPessoa(BaseModel):
    rodada: int
    andamento: Andamento
    definitivos: int
    provisorios: int
    total: int
    exatos: int
    certos: int
    maximo_a_somar: int


class PessoaNoRanking(BaseModel):
    agora: datetime
    provisorio: bool
    geral: LinhaSaida
    rodadas: list[RodadaDaPessoa]


class PlacarSaida(BaseModel):
    gols_mandante: int
    gols_visitante: int


class JogoPontuado(BaseModel):
    jogo: JogoSaida
    palpite: PlacarSaida | None
    # O jogo não começou: não se diz nem se a outra pessoa palpitou.
    oculto: bool
    situacao: SituacaoPontos
    faixa: Faixa | None
    pontos: int | None


class DetalheDaRodada(BaseModel):
    agora: datetime
    pessoa: PessoaSaida
    resumo: RodadaDaPessoa
    jogos: list[JogoPontuado]


class LinhaDaPrevia(BaseModel):
    pessoa: PessoaSaida
    posicao_atual: int
    posicao: int
    total_atual: int
    total: int


class PreviaSaida(BaseModel):
    # Quantas pessoas mudam de pontuação.
    mudam: int
    linhas: list[LinhaDaPrevia]
