import os
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import event, make_url, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.database import Base, criar_engine, obter_fabrica, obter_sessao
from app.core.memoria import acessos, dados
from app.core.tempo import agora_utc
from app.main import app
from app.modules.auth import service as auth_service
from app.modules.auth.models import Perfil
from app.modules.ranking.service import ultima_soma
from app.services.email.base import FalhaEnvio
from app.services.email.brevo import obter_email
from app.services.resultados.base import (
    ClubeExterno,
    EstadoJogo,
    FonteIndisponivel,
    JogoExterno,
    LinhaClassificacao,
)
from app.services.resultados.goal_api import obter_fonte

# Outro nome permite rodar partes dos testes ao mesmo tempo.
BANCO_DE_TESTE = os.environ.get("BANCO_DE_TESTE", "bolao_teste")
assert BANCO_DE_TESTE.startswith("bolao_teste"), "O banco de teste é apagado"
AGORA = datetime(
    2027, 1, 27, 22, 0, tzinfo=UTC
)  # 19h em Brasília, dia da primeira rodada


def jogo_externo(numero: int = 1, **mudancas) -> JogoExterno:
    campos = {
        "id": f"jogo-{numero}",
        "rodada": 1,
        "mandante": ClubeExterno(f"clube-{numero * 2}", f"Clube {numero * 2}", None),
        "visitante": ClubeExterno(
            f"clube-{numero * 2 + 1}", f"Clube {numero * 2 + 1}", None
        ),
        "inicio": datetime(2027, 1, 27, 21, 0, tzinfo=UTC),
        "estado": EstadoJogo.AGENDADO,
        "periodo": "NOT_STARTED",
        "minuto": None,
        "gols_mandante": None,
        "gols_visitante": None,
        "estadio": None,
        "atualizado_em": None,
    }
    return JogoExterno(**(campos | mudancas))


class FonteFalsa:
    def __init__(self) -> None:
        self.jogos: list[JogoExterno] = [jogo_externo()]
        self.linhas: list[LinhaClassificacao] = [
            LinhaClassificacao("clube-2", 1, 3, 1, 1, 0, 0, 2, 1)
        ]
        self.cota_restante: int | None = 900
        self.erro: Exception | None = None
        self.erro_classificacao = False
        self.chamadas: list[str] = []

    def _chamar(self, nome: str) -> None:
        self.chamadas.append(nome)
        if self.erro:
            raise self.erro

    def jogos_da_temporada(self) -> list[JogoExterno]:
        self._chamar("tabela")
        return self.jogos

    def jogos_entre(self, inicio, fim) -> list[JogoExterno]:
        self._chamar("ao_vivo")
        return self.jogos

    def classificacao(self) -> list[LinhaClassificacao]:
        self._chamar("classificacao")
        if self.erro_classificacao:
            raise FonteIndisponivel("sem classificação")
        return self.linhas


@pytest.fixture(scope="session")
def engine():
    url = make_url(settings.database_url)
    if url.host not in ("localhost", "127.0.0.1"):
        pytest.exit("Os testes só rodam em banco local", returncode=1)

    principal = criar_engine(settings.database_url)
    with principal.connect().execution_options(isolation_level="AUTOCOMMIT") as conexao:
        conexao.execute(text(f"DROP DATABASE IF EXISTS {BANCO_DE_TESTE} WITH (FORCE)"))
        conexao.execute(text(f"CREATE DATABASE {BANCO_DE_TESTE}"))
    principal.dispose()

    url_teste = url.set(database=BANCO_DE_TESTE).render_as_string(hide_password=False)
    config = Config("alembic.ini")
    config.attributes["url"] = url_teste
    command.upgrade(config, "head")
    command.check(config)  # falha se os models e as migrações divergirem

    engine = criar_engine(url_teste)
    yield engine
    engine.dispose()


def esquecer_tudo() -> None:
    """Os ids se repetem de um teste para o outro."""
    for memoria in (ultima_soma, acessos, dados):
        memoria.esquecer()


def limpar_banco(engine) -> None:
    tabelas = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conexao:
        conexao.execute(text(f"TRUNCATE {tabelas} RESTART IDENTITY"))


@pytest.fixture
def consultas(engine) -> Iterator[list[str]]:
    """Os comandos enviados ao banco. Esvazie com clear() antes do que quer medir."""
    enviados: list[str] = []

    def anotar(_conexao, _cursor, comando, *_):
        enviados.append(comando)

    event.listen(engine, "before_cursor_execute", anotar)
    yield enviados
    event.remove(engine, "before_cursor_execute", anotar)


@pytest.fixture
def fabrica(engine) -> Iterator[sessionmaker[Session]]:
    esquecer_tudo()
    yield sessionmaker(engine, expire_on_commit=False)
    limpar_banco(engine)


@pytest.fixture
def sessao(fabrica) -> Iterator[Session]:
    with fabrica() as sessao:
        yield sessao


@pytest.fixture
def fonte() -> FonteFalsa:
    return FonteFalsa()


class EmailFalso:
    def __init__(self) -> None:
        self.enviados: list[tuple[str, str]] = []
        self.falhar = False

    def enviar(self, para: str, assunto: str, texto: str) -> None:
        if self.falhar:
            raise FalhaEnvio("fora do ar")
        self.enviados.append((para, texto))


@pytest.fixture
def correio() -> EmailFalso:
    return EmailFalso()


SENHA = "senha-correta"


@pytest.fixture
def criar_conta(fabrica):
    def _criar(email="ana@example.com", perfil=Perfil.PARTICIPANTE, nome="Ana") -> int:
        with fabrica() as sessao:
            usuario = auth_service.criar_usuario(
                sessao, nome, email, SENHA, perfil, agora_utc()
            )
            sessao.commit()
            return usuario.id

    return _criar


@pytest.fixture
def entrar(cliente):
    """Faz login e devolve o cabeçalho com o JWT."""

    def _entrar(email="ana@example.com", senha=SENHA) -> dict[str, str]:
        r = cliente.post("/api/auth/login", json={"email": email, "senha": senha})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['token_acesso']}"}

    return _entrar


@pytest.fixture
def admin(criar_conta, entrar) -> dict[str, str]:
    criar_conta("admin@example.com", Perfil.ADMIN, "Admin")
    return entrar("admin@example.com")


@pytest.fixture
def cliente(fabrica, fonte, correio, monkeypatch) -> Iterator[TestClient]:
    monkeypatch.setattr(settings, "agendador_token", "token-teste")
    monkeypatch.setattr(settings, "goal_webhook_secret", "segredo-teste")
    monkeypatch.setattr(settings, "jwt_segredo", "j" * 40)
    monkeypatch.setattr(settings, "cookie_seguro", False)
    monkeypatch.setattr(settings, "front_url", "https://bolao.example.com/")

    def sessao_de_teste():
        with fabrica() as sessao:
            yield sessao

    app.dependency_overrides[obter_fabrica] = lambda: fabrica
    app.dependency_overrides[obter_sessao] = sessao_de_teste
    app.dependency_overrides[obter_fonte] = lambda: fonte
    app.dependency_overrides[obter_email] = lambda: correio
    yield TestClient(app)
    app.dependency_overrides.clear()
