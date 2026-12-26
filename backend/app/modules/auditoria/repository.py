from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.auditoria.models import Acao, Auditoria


def listar(
    sessao: Session, acao: Acao | None, limite: int, pular: int
) -> tuple[int, list[Auditoria]]:
    """Total e uma página dos registros, do mais recente ao mais antigo."""
    filtro = [] if acao is None else [Auditoria.acao == acao]
    total = sessao.scalar(select(func.count(Auditoria.id)).where(*filtro)) or 0
    consulta = (
        select(Auditoria)
        .where(*filtro)
        .order_by(Auditoria.id.desc())
        .limit(limite)
        .offset(pular)
    )
    return total, list(sessao.scalars(consulta))
