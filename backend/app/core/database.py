from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, MetaData, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

# Maior valor das chaves inteiras no PostgreSQL. Acima disso, a consulta falharia.
ID_MAXIMO = 2**31 - 1


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


def criar_engine(url: str) -> Engine:
    if not url:
        raise RuntimeError("DATABASE_URL não configurado no .env")
    return create_engine(
        url,
        pool_pre_ping=True,
        # prepare_threshold=None: compatível com os poolers do Supabase e do Neon.
        connect_args={"connect_timeout": 5, "prepare_threshold": None},
    )


@lru_cache
def obter_fabrica() -> sessionmaker[Session]:
    return sessionmaker(criar_engine(settings.database_url), expire_on_commit=False)


def obter_sessao() -> Iterator[Session]:
    with obter_fabrica()() as sessao:
        yield sessao
