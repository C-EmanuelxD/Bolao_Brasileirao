from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, Enum, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Tipo(StrEnum):
    TABELA = "tabela"
    AO_VIVO = "ao_vivo"


class Origem(StrEnum):
    AGENDADOR = "agendador"
    WEBHOOK = "webhook"
    ADMINISTRADOR = "administrador"


def _enum(classe: type[StrEnum]) -> Enum:
    return Enum(
        classe,
        native_enum=False,
        length=20,
        values_callable=lambda c: [e.value for e in c],
    )


class Sincronizacao(Base):
    __tablename__ = "sincronizacoes"
    __table_args__ = (Index(None, "tipo", "sucesso", "inicio"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    tipo: Mapped[Tipo] = mapped_column(_enum(Tipo))
    origem: Mapped[Origem] = mapped_column(_enum(Origem))
    inicio: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    fim: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    sucesso: Mapped[bool]
    jogos_criados: Mapped[int] = mapped_column(default=0)
    jogos_alterados: Mapped[int] = mapped_column(default=0)
    erro: Mapped[str | None] = mapped_column(String(500))
    cota_restante: Mapped[int | None]
