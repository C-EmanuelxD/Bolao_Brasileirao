from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DataHora = DateTime(timezone=True)


class SituacaoPagamento(StrEnum):
    PENDENTE = "pendente"
    AGUARDANDO = "aguardando"  # avisou que pagou, e o administrador não conferiu
    NAO_ENCONTRADO = "nao_encontrado"  # o administrador recusou o aviso
    PAGO = "pago"


class Pagamento(Base):
    """Uma linha por pessoa. Quem não tem linha está pendente."""

    __tablename__ = "pagamentos"
    __table_args__ = (
        CheckConstraint(
            "(pago_em IS NULL) = (valor_centavos IS NULL)", name="valor_do_pago"
        ),
    )

    usuario_id: Mapped[int] = mapped_column(
        ForeignKey("usuarios.id"), primary_key=True, autoincrement=False
    )
    avisou_em: Mapped[datetime | None] = mapped_column(DataHora)
    recusado_em: Mapped[datetime | None] = mapped_column(DataHora)
    pago_em: Mapped[datetime | None] = mapped_column(DataHora)
    valor_centavos: Mapped[int | None]
    confirmado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))

    @property
    def situacao(self) -> SituacaoPagamento:
        if self.pago_em is not None:
            return SituacaoPagamento.PAGO
        if self.avisou_em is not None:
            return SituacaoPagamento.AGUARDANDO
        if self.recusado_em is not None:
            return SituacaoPagamento.NAO_ENCONTRADO
        return SituacaoPagamento.PENDENTE
