from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.database import ID_MAXIMO
from app.modules.bolao.pontuacao import Faixa
from app.modules.jogos.schemas import ClubeSaida, JogoSaida
from app.modules.ranking.calculo import SituacaoPontos

Id = Annotated[int, Field(ge=1, le=ID_MAXIMO)]
# Versão do palpite que o aparelho tinha visto. 0 significa que não havia palpite.
Versao = Annotated[int, Field(ge=0, le=ID_MAXIMO)]


class Situacao(StrEnum):
    CONFIRMADO = "confirmado"
    RECUSADO = "recusado"
    INVALIDO = "invalido"
    CONFLITO = "conflito"


class Esquema(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PessoaSaida(Esquema):
    id: int
    nome: str


# Placares


class PalpiteEntrada(BaseModel):
    jogo_id: Id
    # Os gols são conferidos no service: um placar ruim não derruba os outros.
    gols_mandante: int | None = None
    gols_visitante: int | None = None
    versao: Versao = 0


class PalpitesEntrada(BaseModel):
    palpites: Annotated[list[PalpiteEntrada], Field(min_length=1, max_length=380)]

    @model_validator(mode="after")
    def um_por_jogo(self) -> Self:
        if len({p.jogo_id for p in self.palpites}) != len(self.palpites):
            raise ValueError("Envie um só palpite por jogo")
        return self


class PalpiteSaida(Esquema):
    gols_mandante: int
    gols_visitante: int
    versao: int
    atualizado_em: datetime


class ResultadoPalpite(BaseModel):
    jogo_id: int
    situacao: Situacao
    mensagem: str | None = None
    # O palpite que está valendo no servidor.
    palpite: PalpiteSaida | None


class ResultadosPalpites(BaseModel):
    agora: datetime
    resultados: list[ResultadoPalpite]


class JogoComPalpite(BaseModel):
    jogo: JogoSaida
    palpite: PalpiteSaida | None
    situacao_pontos: SituacaoPontos
    faixa: Faixa | None
    # Nulo enquanto o jogo não vale pontos.
    pontos: int | None


class RodadaPalpites(BaseModel):
    agora: datetime
    rodada: int
    abertos_sem_palpite: int
    jogos: list[JogoComPalpite]


class Pendentes(BaseModel):
    agora: datetime
    total: int
    jogos: list[JogoSaida]


class PalpiteDePessoa(BaseModel):
    pessoa: PessoaSaida
    gols_mandante: int
    gols_visitante: int
    faixa: Faixa | None
    pontos: int | None


class PalpitesDoJogo(BaseModel):
    agora: datetime
    jogo: JogoSaida
    meu_palpite: PalpiteSaida | None
    # Falso até o jogo começar de fato. Enquanto isso, as listas vêm vazias.
    revelado: bool
    situacao_pontos: SituacaoPontos
    palpites: list[PalpiteDePessoa]
    sem_palpite: list[PessoaSaida]


# Campeão


class CampeaoEntrada(BaseModel):
    clube_id: Id
    versao: Versao = 0


class CampeaoSaida(Esquema):
    clube: ClubeSaida
    versao: int
    atualizado_em: datetime


class ResultadoCampeao(BaseModel):
    agora: datetime
    situacao: Situacao
    mensagem: str | None = None
    palpite: CampeaoSaida | None


class MeuCampeao(BaseModel):
    agora: datetime
    fecha_em: datetime | None
    aberto: bool
    palpite: CampeaoSaida | None


class CampeaoDePessoa(BaseModel):
    pessoa: PessoaSaida
    clube: ClubeSaida


class CampeoesDeTodos(BaseModel):
    agora: datetime
    # Falso até o primeiro jogo começar de fato. Enquanto isso, as listas vêm vazias.
    revelado: bool
    palpites: list[CampeaoDePessoa]
    sem_palpite: list[PessoaSaida]
