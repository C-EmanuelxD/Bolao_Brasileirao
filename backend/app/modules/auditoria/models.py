from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import DateTime, Enum, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.modules.auth.models import Usuario


class Acao(StrEnum):
    PARTICIPANTE_EDITADO = "participante_editado"
    ZONA_CORRIGIDA = "zona_corrigida"
    REGRAS_ALTERADAS = "regras_alteradas"
    RESULTADO_CORRIGIDO = "resultado_corrigido"
    CORRECAO_DESFEITA = "correcao_desfeita"
    PAGAMENTO_CONFIRMADO = "pagamento_confirmado"
    AVISO_RECUSADO = "aviso_recusado"
    PAGAMENTO_DESFEITO = "pagamento_desfeito"
    RESULTADO_HOMOLOGADO = "resultado_homologado"
    RESULTADO_REABERTO = "resultado_reaberto"


class Auditoria(Base):
    """Uma ação de administrador. Não existe rota para editar ou apagar."""

    __tablename__ = "auditoria"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    acao: Mapped[Acao] = mapped_column(
        Enum(
            Acao,
            native_enum=False,
            length=40,
            values_callable=lambda acoes: [a.value for a in acoes],
        ),
        index=True,
    )
    # Código do participante, clube ou jogo, conforme a ação.
    item_id: Mapped[int | None]
    antes: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    depois: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    motivo: Mapped[str | None] = mapped_column(String(500))
    momento: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    usuario: Mapped[Usuario] = relationship(lazy="joined")
