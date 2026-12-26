from fastapi import APIRouter, Depends

from app.core.tempo import agora_utc
from app.modules.auth.dependencias import (
    AdminAtual,
    SessaoBanco,
    exigir_admin,
    leitor_atual,
)
from app.modules.bolao import service
from app.modules.bolao.schemas import (
    ExemploSaida,
    FaixasEntrada,
    PrazoPagamentoEntrada,
    RegrasEntrada,
    RegrasSaida,
)
from app.modules.leitura import responder

router = APIRouter(tags=["regras"])


@router.get("/regras", dependencies=[Depends(leitor_atual)])
def regras(sessao: SessaoBanco) -> RegrasSaida:
    return responder(
        sessao, ("regras",), lambda agora: service.consultar(sessao, agora)
    )


@router.put("/regras")
def salvar(
    dados: RegrasEntrada, sessao: SessaoBanco, administrador: AdminAtual
) -> RegrasSaida:
    """Envie todas as regras. Só funciona até o primeiro jogo começar.

    Depois dele, só dá para definir a inscrição que ainda estiver vazia, uma vez.
    """
    return service.salvar(sessao, dados, administrador, agora_utc())


@router.put("/regras/prazo-pagamento")
def mudar_prazo_pagamento(
    dados: PrazoPagamentoEntrada, sessao: SessaoBanco, administrador: AdminAtual
) -> RegrasSaida:
    """Pode mudar a qualquer momento, mesmo com as outras regras travadas."""
    return service.mudar_prazo_pagamento(
        sessao, dados.rodada, administrador, agora_utc()
    )


@router.post("/regras/simular", dependencies=[Depends(exigir_admin)])
def simular(dados: FaixasEntrada) -> list[ExemploSaida]:
    """Pontos que palpites de exemplo receberiam. Não grava nada."""
    return service.simular(dados)
