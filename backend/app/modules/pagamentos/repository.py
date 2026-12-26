from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.modules.auth.models import Usuario
from app.modules.pagamentos.models import Pagamento


def valores_pagos(sessao: Session) -> dict[int, int]:
    """Quem tem pagamento confirmado e quanto pagou."""
    consulta = select(Pagamento.usuario_id, Pagamento.valor_centavos).where(
        Pagamento.pago_em.is_not(None)
    )
    return {usuario_id: valor for usuario_id, valor in sessao.execute(consulta)}


def existe_pago(sessao: Session, usuario_id: int | None = None) -> bool:
    pago = exists().where(Pagamento.pago_em.is_not(None))
    if usuario_id is not None:
        pago = pago.where(Pagamento.usuario_id == usuario_id)
    return bool(sessao.scalar(select(pago)))


def listar(sessao: Session) -> list[tuple[Usuario, Pagamento | None]]:
    """Quem está ativo, mais quem saiu depois de pagar ou com um aviso sem resposta."""
    consulta = (
        select(Usuario, Pagamento)
        .outerjoin(Pagamento, Pagamento.usuario_id == Usuario.id)
        .where(
            Usuario.participa,
            or_(
                Usuario.ativo,
                Pagamento.pago_em.is_not(None),
                Pagamento.avisou_em.is_not(None),
            ),
        )
        .order_by(Usuario.nome, Usuario.id)
    )
    return [(usuario, pagamento) for usuario, pagamento in sessao.execute(consulta)]
