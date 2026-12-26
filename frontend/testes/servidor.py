"""Back-end de verdade, com banco SQLite temporário, só para testar as telas.

Uso: servidor.py <pasta do back-end> <arquivo do banco> <porta da API> <porta do site> [jogos | final]
Não usa o PostgreSQL, a Goal API nem o e-mail, e não lê dados do bolão real.
"""

import os
import sys
from datetime import UTC, timedelta
from pathlib import Path

PASTA, BANCO, PORTA_API, PORTA_SITE = sys.argv[1:5]
NO_FIM = "final" in sys.argv[5:]
COM_JOGOS = NO_FIM or "jogos" in sys.argv[5:]
SITE = f"http://localhost:{PORTA_SITE}"

Path(BANCO).unlink(missing_ok=True)
# Vence o que estiver no .env do back-end.
os.environ.update(
    DATABASE_URL="sqlite://",
    JWT_SEGREDO="x" * 48,
    FRONT_URL=SITE,
    CORS_ORIGINS=SITE,
    COOKIE_SEGURO="false",
    AGENDADOR_TOKEN="",
    API_KEY_GOAL="",
    GOAL_WEBHOOK_SECRET="",
    BREVO_API_KEY="",
    EMAIL_REMETENTE="",
)
sys.path.insert(0, PASTA)

import sqlalchemy as sa  # noqa: E402
import uvicorn  # noqa: E402
from sqlalchemy.dialects.sqlite import base as sqlite  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

# O SQLite guarda datas sem fuso. O back-end espera UTC, como no PostgreSQL.
ler_original = sqlite.DATETIME.result_processor


def ler_com_fuso(self, dialeto, tipo):
    converter = ler_original(self, dialeto, tipo)

    def ler(valor):
        data = converter(valor) if converter else valor
        if data is not None and data.tzinfo is None:
            return data.replace(tzinfo=UTC)
        return data

    return ler


sqlite.DATETIME.result_processor = ler_com_fuso

import app.core.database as banco  # noqa: E402
import app.main as principal  # noqa: E402
from app.core.tempo import agora_utc  # noqa: E402
from app.modules.auth import service as auth  # noqa: E402
from app.modules.auth.models import Perfil  # noqa: E402
from app.modules.bolao.models import Regras  # noqa: E402
from app.modules.bolao.service import PADRAO  # noqa: E402
from app.modules.jogos.models import Classificacao, Clube, Jogo  # noqa: E402
from app.modules.pagamentos.models import Pagamento  # noqa: E402
from app.modules.palpites.models import Palpite, PalpiteCampeao  # noqa: E402
from app.modules.sincronizacao.eventos import eventos  # noqa: E402
from app.services.resultados.base import EstadoJogo, FonteIndisponivel  # noqa: E402
from app.services.resultados.goal_api import obter_fonte  # noqa: E402

app = principal.app
engine = sa.create_engine(
    f"sqlite:///{Path(BANCO).as_posix()}", connect_args={"check_same_thread": False}
)


@sa.event.listens_for(engine, "connect")
def criar_travas(conexao, _):
    # Travas do PostgreSQL. No SQLite, só um grava por vez.
    conexao.create_function("pg_advisory_xact_lock", 1, lambda _: None)
    conexao.create_function("pg_try_advisory_xact_lock", 1, lambda _: True)


fabrica = sessionmaker(engine, expire_on_commit=False)
banco.Base.metadata.create_all(engine)


def obter_sessao():
    with fabrica() as sessao:
        yield sessao


app.dependency_overrides[banco.obter_sessao] = obter_sessao
app.dependency_overrides[banco.obter_fabrica] = lambda: fabrica

class SemFonte:
    """No lugar da Goal API: nenhum teste sai para a internet."""

    cota_restante = None

    def __getattr__(self, _):
        raise FonteIndisponivel("Sem fonte de resultados nos testes")


app.dependency_overrides[obter_fonte] = SemFonte

CLUBES = [
    "Athletico-PR", "Atlético-MG", "Bahia", "Bragantino", "Corinthians",
    "Coritiba", "Cruzeiro", "Flamengo", "Fluminense", "Fortaleza",
    "Grêmio", "Juventude", "Mirassol", "Novorizontino", "Palmeiras",
    "Santos", "São Paulo", "Vasco", "Vila Nova", "Vitória",
]  # fmt: skip


def criar_jogos(sessao) -> None:
    """Rodada 1 com 7 jogos, um deles adiado sem data, e rodadas 2 a 4 completas."""
    agora, hora = agora_utc(), timedelta(hours=1)
    clubes = [Clube(externo_id=f"c{i}", nome=nome) for i, nome in enumerate(CLUBES)]
    sessao.add_all(clubes)
    sessao.flush()

    def jogo(rodada, mandante, inicio, estado=EstadoJogo.AGENDADO, foi_adiado=False):
        sessao.add(
            Jogo(
                externo_id=f"{rodada}-{mandante}",
                rodada=rodada,
                mandante_id=clubes[mandante].id,
                visitante_id=clubes[mandante + 1].id,
                inicio=inicio,
                prazo_palpite=inicio,
                atualizado_em=agora,
                estado=estado,
                foi_adiado=foi_adiado,
            )
        )

    for posicao, horas in enumerate((1.3, 1.3, 30, 31, 32, 33)):
        jogo(1, posicao * 2, agora + horas * hora)
    jogo(1, 12, None, EstadoJogo.ADIADO, foi_adiado=True)
    for rodada in (2, 3, 4):
        for posicao in range(10):
            jogo(rodada, posicao * 2, agora + (rodada * 96 + posicao) * hora)


def criar_temporada(sessao) -> None:
    """Os 380 jogos: 378 encerrados em 2 x 1, um ao vivo e um cancelamento a confirmar.

    Com o Palmeiras campeão: Pessoa 1, 1.595 pontos; 2, 1.530; 3, 1.490 e não pagou; 4, 1.350.
    """
    agora = agora_utc()
    inicio = agora - timedelta(days=5)
    clubes = [Clube(externo_id=f"c{i}", nome=nome) for i, nome in enumerate(CLUBES)]
    sessao.add_all(clubes)
    sessao.flush()
    for i in range(380):
        ao_vivo, cancelado = i == 378, i == 379
        estado = EstadoJogo.AO_VIVO if ao_vivo else EstadoJogo.ENCERRADO
        gols = (None, None) if cancelado else (1, 0) if ao_vivo else (2, 1)
        sessao.add(
            Jogo(
                id=i + 1,
                externo_id=f"f{i}",
                rodada=i // 10 + 1,
                mandante_id=clubes[i % 10 * 2].id,
                visitante_id=clubes[i % 10 * 2 + 1].id,
                inicio=inicio,
                prazo_palpite=inicio,
                comecou_em=None if cancelado else inicio,
                atualizado_em=agora,
                estado=EstadoJogo.AGENDADO if cancelado else estado,
                gols_mandante=gols[0],
                gols_visitante=gols[1],
                cancelamento_pendente=cancelado,
                fonte_estado=EstadoJogo.CANCELADO if cancelado else None,
            )
        )
    palmeiras = CLUBES.index("Palmeiras")
    ordem = [palmeiras, *(i for i in range(20) if i != palmeiras)]
    zeros = dict.fromkeys(
        ("vitorias", "empates", "derrotas", "gols_pro", "gols_contra"), 0
    )
    for posicao, i in enumerate(ordem, 1):
        sessao.add(
            Classificacao(
                clube_id=clubes[i].id, posicao=posicao, pontos=90 - posicao, jogos=38,
                atualizado_em=agora, **zeros,
            )
        )  # fmt: skip
    sessao.add(
        Regras(
            id=1, rodada_limite_pagamento=15, atualizado_em=agora,
            **PADRAO | {"inscricao_centavos": 15000},
        )
    )  # fmt: skip
    quando = {"versao": 1, "criado_em": inicio, "atualizado_em": inicio}
    # O administrador é o usuário 1, e a Pessoa 1 é o 2.
    for pessoa, exatos in ((1, 103), (2, 102), (3, 96), (4, 90), (5, 50)):
        for jogo in range(1, exatos + 1):
            sessao.add(
                Palpite(
                    usuario_id=pessoa + 1, jogo_id=jogo,
                    gols_mandante=2, gols_visitante=1, **quando,
                )
            )  # fmt: skip
    for pessoa in (1, 3):
        sessao.add(
            PalpiteCampeao(
                usuario_id=pessoa + 1, clube_id=clubes[palmeiras].id, **quando
            )
        )
    for usuario in (1, 2, 3, 5, 6, 7, 8, 9):
        sessao.add(Pagamento(usuario_id=usuario, pago_em=inicio, valor_centavos=15000))
    sessao.add(Pagamento(usuario_id=10, avisou_em=agora))


with fabrica() as sessao:
    agora = agora_utc()
    auth.criar_usuario(
        sessao, "Admin Teste", "admin@exemplo.com", "senha-admin-1", Perfil.ADMIN, agora
    )
    if COM_JOGOS:
        for i in range(1, 11):
            auth.criar_usuario(
                sessao,
                f"Pessoa {i}",
                f"p{i}@exemplo.com",
                "senha-pessoa-1",
                Perfil.PARTICIPANTE,
                agora,
            )
        (criar_temporada if NO_FIM else criar_jogos)(sessao)
    sessao.commit()


@app.post("/api/teste/jogo/{jogo_id}")
def mudar_jogo(jogo_id: int, dados: dict) -> None:
    """Só existe neste servidor. Faz o papel da Goal API: muda prazo, estado e placar."""
    with fabrica() as sessao:
        jogo = sessao.get(Jogo, jogo_id)
        if "prazo" in dados:
            jogo.inicio = agora_utc() + timedelta(seconds=dados["prazo"])
            jogo.prazo_palpite = jogo.inicio
        if "gols" in dados:
            jogo.estado = EstadoJogo(dados["estado"])
            jogo.gols_mandante, jogo.gols_visitante = dados["gols"]
            jogo.comecou_em = jogo.comecou_em or agora_utc()
        if "fonte" in dados:
            estado, *gols = dados["fonte"]
            jogo.fonte_estado = EstadoJogo(estado)
            jogo.fonte_gols_mandante, jogo.fonte_gols_visitante = gols or (None, None)
            jogo.cancelamento_pendente = estado == "cancelado"
        sessao.commit()
    eventos.publicar({"tipo": "jogos_atualizados"})


uvicorn.run(app, host="127.0.0.1", port=int(PORTA_API), log_level="info")
