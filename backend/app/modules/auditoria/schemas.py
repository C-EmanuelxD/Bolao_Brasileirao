from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.modules.auditoria.models import Acao


class RegistroSaida(BaseModel):
    id: int
    administrador: str
    acao: Acao
    item_id: int | None
    antes: dict[str, Any] | None
    depois: dict[str, Any] | None
    motivo: str | None
    momento: datetime


class AuditoriaSaida(BaseModel):
    total: int
    itens: list[RegistroSaida]
