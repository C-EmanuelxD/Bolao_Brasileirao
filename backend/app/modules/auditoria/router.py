from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.modules.auditoria import service
from app.modules.auditoria.models import Acao
from app.modules.auditoria.schemas import AuditoriaSaida
from app.modules.auth.dependencias import SessaoBanco, exigir_admin

router = APIRouter(tags=["auditoria"], dependencies=[Depends(exigir_admin)])


@router.get("/auditoria")
def auditoria(
    sessao: SessaoBanco,
    acao: Acao | None = None,
    pagina: Annotated[int, Query(ge=1, le=100_000)] = 1,
    por_pagina: Annotated[int, Query(ge=1, le=100)] = 50,
) -> AuditoriaSaida:
    return service.listar(sessao, acao, pagina, por_pagina)
