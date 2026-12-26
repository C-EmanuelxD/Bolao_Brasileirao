from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.modules.auditoria import repository
from app.modules.auditoria.models import Acao, Auditoria
from app.modules.auditoria.schemas import AuditoriaSaida, RegistroSaida
from app.modules.auth.models import Usuario


def registrar(
    sessao: Session,
    admin: Usuario,
    acao: Acao,
    item_id: int | None,
    antes: dict[str, Any] | None,
    depois: dict[str, Any] | None,
    agora: datetime,
    motivo: str | None = None,
) -> None:
    """Não faz commit: quem chama grava a mudança e o registro juntos.

    Nunca passe senhas, tokens, links ou dados pessoais em antes e depois.
    """
    sessao.add(
        Auditoria(
            usuario_id=admin.id,
            acao=acao,
            item_id=item_id,
            antes=antes,
            depois=depois,
            motivo=motivo,
            momento=agora,
        )
    )


def listar(
    sessao: Session, acao: Acao | None, pagina: int, por_pagina: int
) -> AuditoriaSaida:
    total, registros = repository.listar(
        sessao, acao, por_pagina, (pagina - 1) * por_pagina
    )
    return AuditoriaSaida(
        total=total,
        itens=[
            RegistroSaida(
                id=r.id,
                administrador=r.usuario.nome,
                acao=r.acao,
                item_id=r.item_id,
                antes=r.antes,
                depois=r.depois,
                motivo=r.motivo,
                momento=r.momento,
            )
            for r in registros
        ],
    )
