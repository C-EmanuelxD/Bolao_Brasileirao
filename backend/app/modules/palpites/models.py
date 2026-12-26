from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.modules.jogos.models import Clube

DataHora = DateTime(timezone=True)
MAXIMO_DE_GOLS = 99


class Palpite(Base):
    __tablename__ = "palpites"
    __table_args__ = (
        UniqueConstraint("usuario_id", "jogo_id"),
        CheckConstraint(
            f"gols_mandante BETWEEN 0 AND {MAXIMO_DE_GOLS} "
            f"AND gols_visitante BETWEEN 0 AND {MAXIMO_DE_GOLS}",
            name="gols",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    jogo_id: Mapped[int] = mapped_column(ForeignKey("jogos.id"), index=True)
    gols_mandante: Mapped[int]
    gols_visitante: Mapped[int]
    # Sobe a cada mudança. Revela que outro aparelho alterou o palpite (RN25).
    versao: Mapped[int]
    criado_em: Mapped[datetime] = mapped_column(DataHora)
    atualizado_em: Mapped[datetime] = mapped_column(DataHora)


class PalpiteCampeao(Base):
    __tablename__ = "palpites_campeao"

    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), primary_key=True)
    clube_id: Mapped[int] = mapped_column(ForeignKey("clubes.id"))
    versao: Mapped[int]
    criado_em: Mapped[datetime] = mapped_column(DataHora)
    atualizado_em: Mapped[datetime] = mapped_column(DataHora)

    clube: Mapped[Clube] = relationship(lazy="joined")
