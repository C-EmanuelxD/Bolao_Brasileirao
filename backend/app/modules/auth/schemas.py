from datetime import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
)

from app.modules.auth.models import Perfil

Email = Annotated[EmailStr, Field(max_length=254), AfterValidator(str.lower)]
Nome = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)
]
SenhaNova = Annotated[str, Field(min_length=8, max_length=128)]
SenhaDigitada = Annotated[str, Field(min_length=1, max_length=128)]
Token = Annotated[str, Field(min_length=20, max_length=100)]


class Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginEntrada(Entrada):
    email: Email
    senha: SenhaDigitada


class TrocaSenhaEntrada(Entrada):
    senha_atual: SenhaDigitada
    senha_nova: SenhaNova


class EsqueciSenhaEntrada(Entrada):
    email: Email


class RedefinirSenhaEntrada(Entrada):
    token: Token
    senha_nova: SenhaNova


class UsuarioSaida(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nome: str
    email: str
    perfil: Perfil
    ativo: bool
    participa: bool
    criado_em: datetime


class AcessoSaida(BaseModel):
    token_acesso: str
    tipo: str = "Bearer"
    expira_em_segundos: int
    usuario: UsuarioSaida


class Mensagem(BaseModel):
    mensagem: str
