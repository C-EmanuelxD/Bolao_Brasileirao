from typing import Annotated

from fastapi import APIRouter, Depends, Path

from app.core.database import ID_MAXIMO
from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    AdminAtual,
    SessaoBanco,
    UsuarioAtual,
    exigir_admin,
    usuario_atual,
)
from app.modules.pagamentos import service
from app.modules.pagamentos.schemas import (
    InscricaoSaida,
    PagamentoSaida,
    PagamentosSaida,
    PremiosSaida,
)

router = APIRouter(tags=["pagamentos"])
Id = Annotated[int, Path(ge=1, le=ID_MAXIMO)]


@router.get("/inscricao")
def inscricao(sessao: SessaoBanco, usuario: UsuarioAtual) -> InscricaoSaida:
    return service.inscricao(sessao, usuario, agora_utc())


@router.post("/inscricao/aviso")
def avisar(sessao: SessaoBanco, usuario: UsuarioAtual) -> InscricaoSaida:
    """Botão “Já paguei”. O administrador ainda precisa confirmar."""
    return service.avisar(sessao, usuario, agora_utc())


@router.delete("/inscricao/aviso")
def desfazer_aviso(sessao: SessaoBanco, usuario: UsuarioAtual) -> InscricaoSaida:
    return service.desfazer_aviso(sessao, usuario, agora_utc())


@router.get("/premios", dependencies=[Depends(usuario_atual)])
def premios(sessao: SessaoBanco) -> PremiosSaida:
    """Prêmio estimado, só com os pagamentos confirmados."""
    return service.premios(sessao)


@router.get("/pagamentos", dependencies=[Depends(exigir_admin)])
def pagamentos(sessao: SessaoBanco) -> PagamentosSaida:
    return service.listar(sessao, agora_utc())


@router.post("/pagamentos/{usuario_id}/confirmar")
def confirmar(
    usuario_id: Id, sessao: SessaoBanco, administrador: AdminAtual
) -> PagamentoSaida:
    """Funciona com ou sem o aviso da pessoa."""
    return service.confirmar(sessao, usuario_id, administrador, agora_utc())


@router.post("/pagamentos/{usuario_id}/recusar")
def recusar(
    usuario_id: Id, sessao: SessaoBanco, administrador: AdminAtual
) -> PagamentoSaida:
    return service.recusar(sessao, usuario_id, administrador, agora_utc())


@router.post("/pagamentos/{usuario_id}/desfazer")
def desfazer(
    usuario_id: Id, sessao: SessaoBanco, administrador: AdminAtual
) -> PagamentoSaida:
    return service.desfazer(sessao, usuario_id, administrador, agora_utc())
