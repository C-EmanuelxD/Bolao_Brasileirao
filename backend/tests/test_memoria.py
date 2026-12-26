"""Respostas guardadas: não acordam o banco, não ficam velhas e não se misturam."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from app.core import memoria, seguranca
from app.core.memoria import Memoria, acessos, dados
from app.modules import leitura
from app.modules.auth import dependencias
from app.modules.auth.models import Perfil, TentativaLogin, Usuario
from app.modules.jogos import service as jogos_service
from app.services.resultados.base import EstadoJogo
from tests.conftest import AGORA, SENHA, jogo_externo

SEGUNDO, MINUTO, HORA = (
    timedelta(seconds=1),
    timedelta(minutes=1),
    timedelta(hours=1),
)
INICIO = jogo_externo().inicio

COMUNS = [
    "/api/clubes",
    "/api/jogos",
    "/api/jogos?rodada=1",
    "/api/jogos?estado=ao_vivo",
    "/api/jogos/1",
    "/api/jogos/adiados",
    "/api/rodadas/atual",
    "/api/classificacao",
    "/api/regras",
    "/api/ranking",
    "/api/ranking?rodada=1&visao=definitivo",
    "/api/ranking/1",
    "/api/premios",
    "/api/palpites/campeao/todos",
    "/api/sincronizacao",
]
PESSOAIS = [
    "/api/palpites",
    "/api/palpites?rodada=1",
    "/api/palpites/pendentes",
    "/api/palpites/campeao",
    "/api/jogos/1/palpites",
    "/api/ranking/1/rodadas/1",
    "/api/inscricao",
    "/api/resultado",
]


class Relogio:
    """A hora das respostas. O login segue a hora real, em que o token foi criado."""

    def __init__(self, monkeypatch) -> None:
        self.agora = INICIO - 2 * HORA
        monkeypatch.setattr(leitura, "agora_utc", lambda: self.agora)


@pytest.fixture
def relogio(monkeypatch) -> Relogio:
    return Relogio(monkeypatch)


@pytest.fixture
def jogo(sessao, fonte):
    """Grava o jogo 1, com as mudanças pedidas."""

    def _jogo(agora=INICIO - 5 * HORA, **mudancas):
        jogos_service.aplicar_jogos(sessao, [jogo_externo(**mudancas)], agora)
        jogos_service.aplicar_classificacao(sessao, fonte.linhas, agora)
        sessao.commit()

    return _jogo


@pytest.fixture
def ana(criar_conta, entrar, jogo) -> dict[str, str]:
    jogo()
    criar_conta()
    return entrar()


@pytest.fixture
def bia(ana, criar_conta, entrar) -> dict[str, str]:
    criar_conta("bia@example.com", nome="Bia")
    return entrar("bia@example.com")


@pytest.fixture
def ler(cliente):
    def _ler(rota, quem, status=200):
        r = cliente.get(rota, headers=quem)
        assert r.status_code == status, r.text
        return r.json()

    return _ler


def palpitar(cliente, quem, gols, versao=0):
    entrada = {
        "jogo_id": 1,
        "gols_mandante": gols[0],
        "gols_visitante": gols[1],
        "versao": versao,
    }
    r = cliente.put("/api/palpites", json={"palpites": [entrada]}, headers=quem)
    assert r.json()["resultados"][0]["situacao"] == "confirmado", r.text


# Não acorda o banco


@pytest.mark.parametrize("rota", COMUNS + PESSOAIS)
def test_segunda_leitura_e_igual_e_nao_consulta_o_banco(
    ler, ana, relogio, consultas, rota
):
    primeira = ler(rota, ana)
    consultas.clear()
    relogio.agora += 30 * MINUTO
    segunda = ler(rota, ana)
    assert consultas == []
    if isinstance(primeira, dict) and "agora" in primeira:
        assert primeira.pop("agora") != segunda.pop("agora")
    assert segunda == primeira


@pytest.mark.parametrize("rota", COMUNS)
def test_resposta_comum_serve_para_outra_pessoa(
    ler, ana, bia, relogio, consultas, rota
):
    ler("/api/clubes" if rota != "/api/clubes" else "/api/regras", bia)  # login de Bia
    primeira = ler(rota, ana)
    consultas.clear()
    segunda = ler(rota, bia)
    assert consultas == []
    assert segunda == primeira


def test_apos_uma_hora_confere_o_banco(ler, ana, relogio, engine):
    """Uma mudança feita por fora, como no painel do Neon, aparece em até 1 hora."""
    relogio.agora = INICIO - 5 * HORA
    ler("/api/clubes", ana)
    with engine.begin() as conexao:
        conexao.execute(text("UPDATE clubes SET nome = 'Outro'"))
    relogio.agora += HORA - SEGUNDO
    assert ler("/api/clubes", ana)[0]["nome"] != "Outro"
    relogio.agora += SEGUNDO
    assert ler("/api/clubes", ana)[0]["nome"] == "Outro"


# Não mistura pessoas


def test_cada_pessoa_ve_so_o_que_e_seu(cliente, ler, ana, bia, relogio):
    palpitar(cliente, ana, (3, 1))
    for _ in range(2):  # a segunda volta vem da memória
        assert ler("/api/palpites", ana)["jogos"][0]["palpite"]["gols_mandante"] == 3
        assert ler("/api/palpites", bia)["jogos"][0]["palpite"] is None
        assert ler("/api/palpites/pendentes", ana)["total"] == 0
        assert ler("/api/palpites/pendentes", bia)["total"] == 1
        assert ler("/api/jogos/1/palpites", ana)["meu_palpite"]["gols_mandante"] == 3
        do_jogo = ler("/api/jogos/1/palpites", bia)
        assert (do_jogo["meu_palpite"], do_jogo["revelado"]) == (None, False)
        # O palpite de Ana, antes de o jogo começar, só Ana vê.
        [dela] = ler("/api/ranking/1/rodadas/1", ana)["jogos"]
        assert (dela["palpite"]["gols_mandante"], dela["oculto"]) == (3, False)
        [para_bia] = ler("/api/ranking/1/rodadas/1", bia)["jogos"]
        assert (para_bia["palpite"], para_bia["oculto"]) == (None, True)


def test_campeao_e_inscricao_sao_de_cada_um(cliente, ler, ana, bia, relogio):
    r = cliente.put(
        "/api/palpites/campeao", json={"clube_id": 1, "versao": 0}, headers=ana
    )
    assert r.status_code == 200
    for _ in range(2):
        assert ler("/api/palpites/campeao", ana)["palpite"]["clube"]["id"] == 1
        assert ler("/api/palpites/campeao", bia)["palpite"] is None


# Não fica velho


def test_gravacoes_aparecem_no_pedido_seguinte(cliente, ler, ana, admin, jogo, relogio):
    def gols():
        palpite = ler("/api/palpites", ana)["jogos"][0]["palpite"]
        return palpite and palpite["gols_mandante"]

    assert gols() is None
    palpitar(cliente, ana, (2, 0))
    assert gols() == 2
    palpitar(cliente, ana, (4, 0), versao=1)
    assert gols() == 4

    def nomes():
        return [x["pessoa"]["nome"] for x in ler("/api/ranking", ana)["linhas"]]

    assert "Ana" in nomes()
    r = cliente.patch("/api/participantes/1", json={"nome": "Ana Maria"}, headers=admin)
    assert r.status_code == 200
    assert "Ana Maria" in nomes()

    def zona():
        return ler("/api/classificacao", ana)[0]["zona_corrigida"]

    assert zona() is False
    clube = ler("/api/classificacao", ana)[0]["clube"]["id"]
    corrigir = {"zona": "rebaixamento"}
    r = cliente.patch(f"/api/clubes/{clube}/zona", json=corrigir, headers=admin)
    assert r.status_code == 204, r.text
    assert zona() is True

    assert ler("/api/jogos/1", ana)["estado"] == "agendado"
    jogo(INICIO, estado=EstadoJogo.AO_VIVO, gols_mandante=0, gols_visitante=0)
    assert ler("/api/jogos/1", ana)["estado"] == "ao_vivo"
    assert ler("/api/jogos/1/palpites", ana)["revelado"] is True


def test_regras_e_pagamento_aparecem_no_pedido_seguinte(cliente, ler, ana, admin):
    assert ler("/api/inscricao", ana)["inscricao_centavos"] is None
    regras = ler("/api/regras", ana)
    campos = cliente.get("/openapi.json").json()["components"]["schemas"][
        "RegrasEntrada"
    ]["properties"]
    novas = {c: regras[c] for c in campos if c in regras} | {"inscricao_centavos": 5000}
    r = cliente.put("/api/regras", json=novas, headers=admin)
    assert r.status_code == 200, r.text
    assert ler("/api/regras", ana)["inscricao_centavos"] == 5000
    assert ler("/api/inscricao", ana)["situacao"] == "pendente"
    assert cliente.post("/api/inscricao/aviso", headers=ana).status_code == 200
    assert ler("/api/inscricao", ana)["situacao"] == "aguardando"
    premio = ler("/api/premios", ana)
    assert cliente.post("/api/pagamentos/1/confirmar", headers=admin).status_code == 200
    assert ler("/api/inscricao", ana)["situacao"] == "pago"
    assert ler("/api/premios", ana) != premio


def test_o_prazo_vence_na_hora_certa_sem_nenhuma_gravacao(ler, ana, relogio):
    relogio.agora = INICIO - SEGUNDO
    assert ler("/api/palpites", ana)["abertos_sem_palpite"] == 1
    assert ler("/api/jogos/1", ana)["estado"] == "agendado"
    assert ler("/api/regras", ana)["travado"] is False
    relogio.agora = INICIO
    assert ler("/api/palpites", ana)["abertos_sem_palpite"] == 0
    assert ler("/api/jogos/1", ana)["estado"] == "atrasado"
    assert ler("/api/regras", ana)["travado"] is True


# Acesso


def test_sair_vale_na_hora(cliente, ler, ana):
    ler("/api/jogos", ana)
    assert cliente.post("/api/auth/sair").status_code == 204
    ler("/api/jogos", ana, status=401)


def test_token_de_dias_atras_cai_ao_sair(cliente, ler, ana):
    antigo = seguranca.criar_jwt(1, 1, dependencias.agora_utc() - timedelta(days=6))
    antigo = {"Authorization": f"Bearer {antigo}"}
    ler("/api/jogos", antigo)
    assert cliente.post("/api/auth/sair").status_code == 204
    ler("/api/jogos", antigo, status=401)


def test_trocar_a_senha_derruba_os_outros_aparelhos(cliente, ler, ana, entrar):
    outro = entrar()
    ler("/api/jogos", ana)
    ler("/api/jogos", outro)
    troca = {"senha_atual": SENHA, "senha_nova": "outra-senha-boa"}
    assert cliente.post("/api/auth/senha", json=troca, headers=outro).status_code == 204
    ler("/api/jogos", ana, status=401)
    ler("/api/jogos", outro)


def test_conta_desativada_perde_o_acesso_na_hora(cliente, ler, ana, admin):
    ler("/api/jogos", ana)
    r = cliente.patch("/api/participantes/1", json={"ativo": False}, headers=admin)
    assert r.status_code == 200
    ler("/api/jogos", ana, status=401)


def test_sessao_vencida_nao_vale_pela_memoria(ler, ana, sessao, monkeypatch):
    expira = sessao.scalar(text("SELECT expira_em FROM sessoes"))
    monkeypatch.setattr(dependencias, "agora_utc", lambda: expira - SEGUNDO)
    ler("/api/jogos", ana)
    monkeypatch.setattr(dependencias, "agora_utc", lambda: expira)
    ler("/api/jogos", ana, status=401)


def test_a_memoria_nao_guarda_a_senha(ler, ana):
    ler("/api/jogos", ana)
    [(leitor, *_)] = acessos._itens.values()
    assert vars(leitor) == {
        "id": 1,
        "nome": "Ana",
        "perfil": Perfil.PARTICIPANTE,
        "participa": True,
    }


# A memória


def test_leitura_que_cruzou_com_uma_gravacao_nao_e_guardada():
    m = Memoria()
    versao = m.versao
    m.esquecer()  # alguém gravou enquanto a consulta rodava
    m.guardar(("x",), versao, "velho", AGORA, AGORA + HORA)
    assert m.ler(("x",), AGORA) is None


def test_validade_e_limite_de_itens(monkeypatch):
    monkeypatch.setattr(memoria, "MAXIMO_DE_ITENS", 2)
    m = Memoria()
    for nome in ("a", "b", "c"):
        m.guardar((nome,), m.versao, nome, AGORA, AGORA + HORA)
    assert [m.ler((n,), AGORA) for n in ("a", "b", "c")] == [None, "b", "c"]
    assert m.ler(("c",), AGORA + HORA) is None
    assert m.ler(("c",), AGORA - SEGUNDO) is None


def test_so_o_commit_do_que_importa_apaga(sessao, criar_conta):
    usuario = sessao.get(Usuario, criar_conta())
    antes = (acessos.versao, dados.versao)

    usuario.nome = "Desfeito"
    sessao.flush()
    sessao.rollback()
    sessao.commit()
    assert (acessos.versao, dados.versao) == antes

    sessao.add(TentativaLogin(email="x@example.com", ip="1.1.1.1", momento=AGORA))
    sessao.commit()
    assert (acessos.versao, dados.versao) == antes

    usuario.nome = "Gravado"
    sessao.commit()
    assert acessos.versao > antes[0] and dados.versao > antes[1]
