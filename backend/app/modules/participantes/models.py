from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DataHora = DateTime(timezone=True)


class Convite(Base):
    __tablename__ = "convites"
    __table_args__ = (CheckConstraint("usos <= limite_usos", name="limite"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    # Quando preenchido, só este e-mail pode usar o convite.
    email: Mapped[str | None] = mapped_column(String(254))
    limite_usos: Mapped[int]
    usos: Mapped[int] = mapped_column(default=0)
    criado_por: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    criado_em: Mapped[datetime] = mapped_column(DataHora)
    expira_em: Mapped[datetime] = mapped_column(DataHora)
    revogado_em: Mapped[datetime | None] = mapped_column(DataHora)
