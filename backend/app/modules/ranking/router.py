from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    LeitorAtual,
    SessaoBanco,
    exigir_admin,
    leitor_atual,
)
from app.modules.jogos.schemas import PreviaEntrada
from app.modules.leitura import responder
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


@router.get("/ranking", dependencies=[Depends(leitor_atual)])
def ranking(
    sessao: SessaoBanco,
    rodada: Annotated[int | None, Query(ge=1, le=38)] = None,
    visao: Visao = Visao.AGORA,
) -> RankingSaida:
    return responder(
        sessao,
        ("ranking", rodada, visao),
        lambda agora: service.ranking(sessao, rodada, visao, agora),
    )


@router.get("/ranking/{usuario_id}", dependencies=[Depends(leitor_atual)])
def pessoa(usuario_id: Id, sessao: SessaoBanco) -> PessoaNoRanking:
    return responder(
        sessao,
        ("pessoa_no_ranking", usuario_id),
        lambda agora: service.pessoa(sessao, usuario_id, agora),
    )


@router.get("/ranking/{usuario_id}/rodadas/{rodada}")
def rodada_da_pessoa(
    usuario_id: Id,
    rodada: Annotated[int, Path(ge=1, le=38)],
    sessao: SessaoBanco,
    leitor: LeitorAtual,
) -> DetalheDaRodada:
    return responder(
        sessao,
        ("rodada_da_pessoa", usuario_id, rodada),
        lambda agora: service.rodada_da_pessoa(
            sessao, leitor, usuario_id, rodada, agora
        ),
        de=leitor,
    )


@router.post("/jogos/{jogo_id}/correcao/previa", dependencies=[Depends(exigir_admin)])
def prever_correcao(
    jogo_id: Id, dados: PreviaEntrada, sessao: SessaoBanco
) -> PreviaSaida:
    """Como ficaria o ranking com a correção. Não grava nada."""
    return service.prever_correcao(sessao, jogo_id, dados, agora_utc())
