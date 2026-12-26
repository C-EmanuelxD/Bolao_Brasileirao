from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    SessaoBanco,
    UsuarioAtual,
    exigir_admin,
    usuario_atual,
)
from app.modules.jogos.schemas import PreviaEntrada
from app.modules.ranking import service
from app.modules.ranking.schemas import (
    DetalheDaRodada,
    PessoaNoRanking,
    PreviaSaida,
    RankingSaida,
    Visao,
)

router = APIRouter(tags=["ranking"])
Id = Annotated[int, Path(ge=1, le=ID_MAXIMO)]


@router.get("/ranking", dependencies=[Depends(usuario_atual)])
def ranking(
    sessao: SessaoBanco,
    rodada: Annotated[int | None, Query(ge=1, le=38)] = None,
    visao: Visao = Visao.AGORA,
) -> RankingSaida:
    return service.ranking(sessao, rodada, visao, agora_utc())


@router.get("/ranking/{usuario_id}", dependencies=[Depends(usuario_atual)])
def pessoa(usuario_id: Id, sessao: SessaoBanco) -> PessoaNoRanking:
    return service.pessoa(sessao, usuario_id, agora_utc())


@router.get("/ranking/{usuario_id}/rodadas/{rodada}")
def rodada_da_pessoa(
    usuario_id: Id,
    rodada: Annotated[int, Path(ge=1, le=38)],
    sessao: SessaoBanco,
    usuario: UsuarioAtual,
) -> DetalheDaRodada:
    return service.rodada_da_pessoa(sessao, usuario, usuario_id, rodada, agora_utc())


@router.post("/jogos/{jogo_id}/correcao/previa", dependencies=[Depends(exigir_admin)])
def prever_correcao(
    jogo_id: Id, dados: PreviaEntrada, sessao: SessaoBanco
) -> PreviaSaida:
    """Como ficaria o ranking com a correção. Não grava nada."""
    return service.prever_correcao(sessao, jogo_id, dados, agora_utc())
