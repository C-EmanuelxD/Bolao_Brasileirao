from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import BaseModel, Field, model_validator

from app.modules.auth.models import Perfil
from app.modules.auth.schemas import Email, Entrada, Nome, SenhaNova, Token


class SituacaoConvite(StrEnum):
    VALIDO = "valido"
    ESGOTADO = "esgotado"
    VENCIDO = "vencido"
    REVOGADO = "revogado"


class ConviteEntrada(Entrada):
    email: Email | None = None
    limite_usos: Annotated[int, Field(ge=1, le=50)] = 1
    validade_dias: Annotated[int, Field(ge=1, le=30)] = 7

    @model_validator(mode="after")
    def email_tem_um_uso(self) -> Self:
        if self.email and self.limite_usos != 1:
            raise ValueError("Convite para um e-mail específico tem um único uso")
        return self


class ConviteSaida(BaseModel):
    id: int
    email: str | None
    limite_usos: int
    usos: int
    situacao: SituacaoConvite
    criado_em: datetime
    expira_em: datetime


class ConviteCriado(ConviteSaida):
    # Exibido só na criação: o banco guarda apenas o hash.
    link: str
    email_enviado: bool


class ConsultaConviteEntrada(Entrada):
    token: Token


class ConsultaConviteSaida(BaseModel):
    valido: bool
    email: str | None = None


class CadastroEntrada(Entrada):
    token: Token
    nome: Nome
    email: Email
    senha: SenhaNova


class ParticipanteEdicao(Entrada):
    """Campos ausentes ou nulos ficam como estão."""

    nome: Nome | None = None
    email: Email | None = None
    perfil: Perfil | None = None
    ativo: bool | None = None
    participa: bool | None = None


class LinkSenhaSaida(BaseModel):
    link: str
    expira_em: datetime
