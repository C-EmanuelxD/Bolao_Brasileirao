import hashlib
import secrets
import unicodedata
from datetime import datetime, timedelta
from functools import lru_cache
from threading import BoundedSemaphore

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings
from app.core.erros import ErroApi

# Sair ou trocar a senha vale na hora: a sessão é conferida em todo pedido.
VALIDADE_JWT = timedelta(days=7)
ALGORITMO = "HS256"

# Cada cálculo usa 19 MiB. O limite evita esgotar a memória de um servidor pequeno.
_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)
_vagas = BoundedSemaphore(4)


def _normalizar(senha: str) -> str:
    # O mesmo acento pode ser digitado com bytes diferentes em cada aparelho.
    return unicodedata.normalize("NFKC", senha)


def gerar_hash(senha: str) -> str:
    with _vagas:
        return _hasher.hash(_normalizar(senha))


@lru_cache
def _hash_falso() -> str:
    return gerar_hash(secrets.token_urlsafe())


def conferir_senha(senha_hash: str | None, senha: str) -> bool:
    """Sem hash (conta inexistente), gasta o mesmo tempo e devolve False."""
    alvo = senha_hash or _hash_falso()
    try:
        with _vagas:
            _hasher.verify(alvo, _normalizar(senha))
    except (VerificationError, InvalidHashError):
        return False
    return senha_hash is not None


def novo_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    # Os tokens já são aleatórios e longos, por isso um hash rápido basta.
    return hashlib.sha256(token.encode()).hexdigest()


def _segredo() -> str:
    if len(settings.jwt_segredo) < 32:
        raise ErroApi(503, "JWT_SEGREDO não configurado")
    return settings.jwt_segredo


def criar_jwt(usuario_id: int, sessao_id: int, agora: datetime) -> str:
    conteudo = {
        "sub": str(usuario_id),
        "sid": sessao_id,
        "iat": agora,
        "exp": agora + VALIDADE_JWT,
    }
    return jwt.encode(conteudo, _segredo(), algorithm=ALGORITMO)


def ler_jwt(token: str) -> tuple[int, int] | None:
    """Devolve (usuário, sessão), ou None se o token não for válido."""
    try:
        conteudo = jwt.decode(
            token,
            _segredo(),
            algorithms=[ALGORITMO],
            options={"require": ["sub", "sid", "exp"]},
        )
        return int(conteudo["sub"]), int(conteudo["sid"])
    except (jwt.InvalidTokenError, TypeError, ValueError):
        return None
