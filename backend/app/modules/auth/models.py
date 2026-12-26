from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DataHora = DateTime(timezone=True)


class Perfil(StrEnum):
    ADMIN = "admin"
    PARTICIPANTE = "participante"


class Usuario(Base):
    __tablename__ = "usuarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(80))
    # Sempre em minúsculas.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    senha_hash: Mapped[str] = mapped_column(String(255))
    perfil: Mapped[Perfil] = mapped_column(
        Enum(
            Perfil,
            native_enum=False,
            length=20,
            values_callable=lambda perfis: [p.value for p in perfis],
        )
    )
    ativo: Mapped[bool] = mapped_column(default=True)
    # Falso para um administrador que só organiza: fica fora de palpites e ranking.
    participa: Mapped[bool] = mapped_column(default=True, server_default=true())
    criado_em: Mapped[datetime] = mapped_column(DataHora)


class Sessao(Base):
    """Um aparelho conectado. Guarda só o hash do token de renovação."""

    __tablename__ = "sessoes"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    token_anterior_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    criada_em: Mapped[datetime] = mapped_column(DataHora)
    renovada_em: Mapped[datetime] = mapped_column(DataHora)
    expira_em: Mapped[datetime] = mapped_column(DataHora)
    encerrada_em: Mapped[datetime | None] = mapped_column(DataHora)


class TentativaLogin(Base):
    __tablename__ = "tentativas_login"
    __table_args__ = (Index(None, "email", "momento"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    ip: Mapped[str] = mapped_column(String(64))
    momento: Mapped[datetime] = mapped_column(DataHora)


class TokenSenha(Base):
    """Link para criar uma senha nova, pedido pela pessoa ou gerado pelo administrador."""

    __tablename__ = "tokens_senha"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    criado_em: Mapped[datetime] = mapped_column(DataHora)
    expira_em: Mapped[datetime] = mapped_column(DataHora)
    usado_em: Mapped[datetime | None] = mapped_column(DataHora)
    criado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))
