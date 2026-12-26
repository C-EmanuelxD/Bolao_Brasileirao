from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Resultado(Base):
    """Uma linha só, que existe enquanto o resultado está homologado."""

    __tablename__ = "resultado"
    __table_args__ = (CheckConstraint("id = 1", name="linha_unica"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    campeao_id: Mapped[int] = mapped_column(ForeignKey("clubes.id"))
    homologado_por: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    homologado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ResultadoLinha(Base):
    """Classificação final. Guarda o código da pessoa, e não o nome."""

    __tablename__ = "resultado_linhas"

    usuario_id: Mapped[int] = mapped_column(
        ForeignKey("usuarios.id"), primary_key=True, autoincrement=False
    )
    posicao: Mapped[int]
    # Sem o bônus de campeão.
    pontos: Mapped[int]
    bonus_campeao: Mapped[int]
    exatos: Mapped[int]
    certos: Mapped[int]
    # None para quem não recebe prêmio.
    premio_centavos: Mapped[int | None]
