from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import SessaoBanco, UsuarioAtual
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
    usuario: UsuarioAtual,
    rodada: Annotated[int | None, Query(ge=1, le=38)] = None,
) -> RodadaPalpites:
    """Sem informar a rodada, devolve a atual."""
    return service.palpites_da_rodada(sessao, usuario, rodada, agora_utc())


@router.put("/palpites")
def salvar(
    dados: PalpitesEntrada, sessao: SessaoBanco, usuario: UsuarioAtual
) -> ResultadosPalpites:
    """Responde 200 com a situação de cada jogo: confira uma a uma."""
    return service.salvar(sessao, usuario, dados.palpites, agora_utc())


@router.get("/palpites/pendentes")
def pendentes(
    sessao: SessaoBanco,
    usuario: UsuarioAtual,
    limite: Annotated[int, Query(ge=1, le=380)] = 10,
) -> Pendentes:
    return service.pendentes(sessao, usuario, limite, agora_utc())


@router.get("/palpites/campeao")
def meu_campeao(sessao: SessaoBanco, usuario: UsuarioAtual) -> MeuCampeao:
    return service.meu_campeao(sessao, usuario, agora_utc())


@router.put("/palpites/campeao")
def salvar_campeao(
    dados: CampeaoEntrada, sessao: SessaoBanco, usuario: UsuarioAtual
) -> ResultadoCampeao:
    return service.salvar_campeao(sessao, usuario, dados, agora_utc())


@router.get("/palpites/campeao/todos")
def campeoes_de_todos(sessao: SessaoBanco, _: UsuarioAtual) -> CampeoesDeTodos:
    return service.campeoes_de_todos(sessao, agora_utc())


@router.get("/jogos/{jogo_id}/palpites")
def palpites_do_jogo(
    jogo_id: Annotated[int, Path(ge=1, le=ID_MAXIMO)],
    sessao: SessaoBanco,
    usuario: UsuarioAtual,
) -> PalpitesDoJogo:
    return service.palpites_do_jogo(sessao, usuario, jogo_id, agora_utc())
