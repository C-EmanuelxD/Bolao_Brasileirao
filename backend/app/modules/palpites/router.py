from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import LeitorAtual, SessaoBanco, UsuarioAtual
from app.modules.leitura import responder
from app.modules.palpites import service
from app.modules.palpites.schemas import (
    CampeaoEntrada,
    CampeoesDeTodos,
    MeuCampeao,
    PalpitesDoJogo,
    PalpitesEntrada,
    Pendentes,
    ResultadoCampeao,
    ResultadosPalpites,
    RodadaPalpites,
)

router = APIRouter(tags=["palpites"])


@router.get("/palpites")
def meus_palpites(
    sessao: SessaoBanco,
    leitor: LeitorAtual,
    rodada: Annotated[int | None, Query(ge=1, le=38)] = None,
) -> RodadaPalpites:
    """Sem informar a rodada, devolve a atual."""
    return responder(
        sessao,
        ("meus_palpites", rodada),
        lambda agora: service.palpites_da_rodada(sessao, leitor, rodada, agora),
        de=leitor,
    )


@router.put("/palpites")
def salvar(
    dados: PalpitesEntrada, sessao: SessaoBanco, usuario: UsuarioAtual
) -> ResultadosPalpites:
    """Responde 200 com a situação de cada jogo: confira uma a uma."""
    return service.salvar(sessao, usuario, dados.palpites, agora_utc())


@router.get("/palpites/pendentes")
def pendentes(
    sessao: SessaoBanco,
    leitor: LeitorAtual,
    limite: Annotated[int, Query(ge=1, le=380)] = 10,
) -> Pendentes:
    return responder(
        sessao,
        ("pendentes", limite),
        lambda agora: service.pendentes(sessao, leitor, limite, agora),
        de=leitor,
    )


@router.get("/palpites/campeao")
def meu_campeao(sessao: SessaoBanco, leitor: LeitorAtual) -> MeuCampeao:
    return responder(
        sessao,
        ("meu_campeao",),
        lambda agora: service.meu_campeao(sessao, leitor, agora),
        de=leitor,
    )


@router.put("/palpites/campeao")
def salvar_campeao(
    dados: CampeaoEntrada, sessao: SessaoBanco, usuario: UsuarioAtual
) -> ResultadoCampeao:
    return service.salvar_campeao(sessao, usuario, dados, agora_utc())


@router.get("/palpites/campeao/todos")
def campeoes_de_todos(sessao: SessaoBanco, _: LeitorAtual) -> CampeoesDeTodos:
    return responder(
        sessao,
        ("campeoes_de_todos",),
        lambda agora: service.campeoes_de_todos(sessao, agora),
    )


@router.get("/jogos/{jogo_id}/palpites")
def palpites_do_jogo(
    jogo_id: Annotated[int, Path(ge=1, le=ID_MAXIMO)],
    sessao: SessaoBanco,
    leitor: LeitorAtual,
) -> PalpitesDoJogo:
    return responder(
        sessao,
        ("palpites_do_jogo", jogo_id),
        lambda agora: service.palpites_do_jogo(sessao, leitor, jogo_id, agora),
        de=leitor,
    )
