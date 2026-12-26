from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Query
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import ID_MAXIMO, obter_fabrica, obter_sessao
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import AdminAtual, exigir_admin, leitor_atual
from app.modules.jogos import repository, service
from app.modules.jogos.schemas import (
    ClassificacaoSaida,
    ClubeSaida,
    CorrecaoEntrada,
    DesfazerEntrada,
    EstadoExibido,
    JogoDetalhe,
    JogoSaida,
    PendenciaSaida,
    RodadaSaida,
    ZonaEntrada,
)
from app.modules.leitura import responder
from app.modules.sincronizacao import service as sincronizacao
from app.modules.sincronizacao.models import Origem
from app.services.resultados.base import FonteResultados
from app.services.resultados.goal_api import obter_fonte

router = APIRouter(tags=["jogos"], dependencies=[Depends(leitor_atual)])
Sessao = Annotated[Session, Depends(obter_sessao)]
Id = Annotated[int, Path(ge=1, le=ID_MAXIMO)]


@router.get("/clubes")
def clubes(sessao: Sessao) -> list[ClubeSaida]:
    return responder(
        sessao,
        ("clubes",),
        lambda _: [
            ClubeSaida.model_validate(c) for c in repository.listar_clubes(sessao)
        ],
    )


@router.get("/jogos")
def jogos(
    sessao: Sessao,
    rodada: Annotated[int | None, Query(ge=1, le=38)] = None,
    estado: EstadoExibido | None = None,
) -> list[JogoSaida]:
    return responder(
        sessao,
        ("jogos", rodada, estado),
        lambda agora: service.listar_jogos(sessao, agora, rodada, estado),
    )


# As rotas fixas precisam vir antes de /jogos/{jogo_id}.
@router.get("/jogos/pendencias", dependencies=[Depends(exigir_admin)])
def pendencias(sessao: Sessao) -> list[PendenciaSaida]:
    """Cancelamentos a confirmar e correções que divergem do fornecedor."""
    return service.pendencias(sessao, agora_utc())


@router.get("/jogos/adiados")
def adiados(sessao: Sessao) -> list[JogoSaida]:
    return responder(
        sessao, ("adiados",), lambda agora: service.listar_adiados(sessao, agora)
    )


@router.get("/jogos/{jogo_id}")
def jogo(sessao: Sessao, jogo_id: Id) -> JogoDetalhe:
    detalhe = responder(
        sessao,
        ("jogo", jogo_id),
        lambda agora: service.detalhar_jogo(sessao, agora, jogo_id),
    )
    if detalhe is None:
        raise HTTPException(404, "Jogo não encontrado")
    return detalhe


@router.put("/jogos/{jogo_id}/correcao")
def corrigir(
    jogo_id: Id, dados: CorrecaoEntrada, sessao: Sessao, administrador: AdminAtual
) -> JogoDetalhe:
    """Muda placar ou estado. Placar corrigido não é mais sobrescrito pela API."""
    return service.corrigir(sessao, jogo_id, dados, administrador, agora_utc())


@router.post("/jogos/{jogo_id}/correcao/desfazer")
def desfazer_correcao(
    jogo_id: Id,
    dados: DesfazerEntrada,
    sessao: Sessao,
    administrador: AdminAtual,
    tarefas: BackgroundTasks,
    fabrica: Annotated[sessionmaker[Session], Depends(obter_fabrica)],
    fonte: Annotated[FonteResultados, Depends(obter_fonte)],
) -> JogoDetalhe:
    """Volta a seguir a API, que é consultada logo depois da resposta."""
    detalhe = service.desfazer_correcao(
        sessao, jogo_id, dados.motivo, administrador, agora_utc()
    )
    tarefas.add_task(
        sincronizacao.sincronizar, fabrica, fonte, Origem.ADMINISTRADOR, True
    )
    return detalhe


@router.get("/rodadas/atual")
def rodada_atual(sessao: Sessao) -> RodadaSaida:
    rodada = responder(
        sessao, ("rodada_atual",), lambda agora: service.rodada_atual(sessao, agora)
    )
    if rodada is None:
        raise HTTPException(404, "Os jogos ainda não foram importados")
    return rodada


@router.get("/classificacao")
def classificacao(sessao: Sessao) -> list[ClassificacaoSaida]:
    return responder(
        sessao, ("classificacao",), lambda _: service.classificacao(sessao)
    )


@router.patch("/clubes/{clube_id}/zona", status_code=204)
def corrigir_zona(
    clube_id: Id,
    dados: ZonaEntrada,
    sessao: Sessao,
    administrador: AdminAtual,
) -> None:
    service.corrigir_zona(sessao, clube_id, dados.zona, administrador, agora_utc())
