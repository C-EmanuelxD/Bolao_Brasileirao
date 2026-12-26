from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.core.database import ID_MAXIMO
from app.modules.jogos.schemas import ClubeSaida, JogoSaida, Motivo
from app.modules.pagamentos.schemas import PremiosSaida
from app.modules.palpites.schemas import PessoaSaida


class LinhaFinal(BaseModel):
    posicao: int
    pessoa: PessoaSaida
    # Sem o bônus. O total é a soma dos dois.
    pontos: int
    bonus_campeao: int
    total: int
    exatos: int
    certos: int
    premio_centavos: int | None


class ResultadoSaida(BaseModel):
    """Antes da publicação, só diz que o resultado ainda não saiu."""

    agora: datetime
    homologado_em: datetime | None
    campeao: ClubeSaida | None = None
    acertaram_campeao: list[PessoaSaida] = []
    participantes: int = 0
    # Posições 1, 2 e 3. Empates podem trazer mais de três pessoas, ou menos posições.
    podio: list[LinhaFinal] = []
    # Quem recebe prêmio. Quem não pagou é pulado, então pode haver alguém fora do pódio.
    premiados: list[LinhaFinal] = []
    premios: PremiosSaida | None = None
    # Nula para quem não está no ranking.
    minha_linha: LinhaFinal | None = None


class Bloqueio(StrEnum):
    JOGOS_NAO_IMPORTADOS = "jogos_nao_importados"
    JOGOS_REPETIDOS = "jogos_repetidos"
    JOGOS_PENDENTES = "jogos_pendentes"
    CANCELAMENTO_A_CONFIRMAR = "cancelamento_a_confirmar"
    ENCERRADO_SEM_PLACAR = "encerrado_sem_placar"
    AVISO_DE_PAGAMENTO = "aviso_de_pagamento"
    CAMPEAO_INDEFINIDO = "campeao_indefinido"


class Alerta(StrEnum):
    INSCRICOES_PENDENTES = "inscricoes_pendentes"
    PLACAR_DIVERGENTE = "placar_divergente"
    JOGO_RECENTE = "jogo_recente"
    PREMIO_SEM_DONO = "premio_sem_dono"


class Item(BaseModel):
    mensagem: str
    # Quantos jogos ou pessoas. A lista de jogos traz só os primeiros.
    total: int = 0
    jogos: list[JogoSaida] = []
    pessoas: list[PessoaSaida] = []


class ItemBloqueio(Item):
    tipo: Bloqueio


class ItemAlerta(Item):
    tipo: Alerta
    valor_centavos: int | None = None


class ConferenciaSaida(BaseModel):
    agora: datetime
    # Preenchido se o resultado já foi publicado. Nesse caso, só resta reabrir.
    homologado_em: datetime | None
    pode_homologar: bool
    # Envie de volta ao homologar. Muda se o resultado mudar.
    codigo: str | None
    jogos_cadastrados: int
    jogos_concluidos: int
    bloqueios: list[ItemBloqueio]
    avisos: list[ItemAlerta]
    # O 1º da tabela. Nulo se ela estiver incompleta.
    campeao_sugerido: ClubeSaida | None
    # O usado nesta conferência: o pedido ou, sem pedido, o sugerido.
    campeao: ClubeSaida | None
    exige_motivo: bool
    acertaram_campeao: list[PessoaSaida]
    linhas: list[LinhaFinal]
    premios: PremiosSaida


class HomologarEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Sempre obrigatório: o administrador confirma quem foi o campeão.
    campeao_id: Annotated[int, Field(ge=1, le=ID_MAXIMO)]
    codigo: Annotated[str, Field(min_length=1, max_length=64)]
    # Obrigatório quando o campeão não é o sugerido.
    motivo: Motivo | None = None


class ReabrirEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    motivo: Motivo
