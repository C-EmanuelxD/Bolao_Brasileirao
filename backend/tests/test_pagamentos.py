import random
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.core.tempo import agora_utc
from app.modules.auditoria.models import Auditoria
from app.modules.bolao.service import PADRAO
from app.modules.jogos import service as jogos_service
from app.modules.pagamentos.premios import dividir, premiar
from app.modules.ranking.calculo import Linha
from app.modules.sincronizacao.eventos import eventos
from app.services.resultados.base import EstadoJogo
from tests.conftest import jogo_externo

RATEIO = (60, 25, 15)
VALOR = 15000


def linhas(*posicoes: int) -> list[Linha]:
    """A pessoa 1 é a primeira da lista, a 2 é a segunda..."""
    return [Linha(n, posicao, 0, 0, 0, 0, 0) for n, posicao in enumerate(posicoes, 1)]


# Divisão do dinheiro


@pytest.mark.parametrize(
    ("arrecadado", "taxa", "esperado"),
    [
        (165000, 0, (0, (99000, 41250, 24750))),  # exemplo do protótipo
        (165000, 10, (16500, (89100, 37125, 22275))),
        (0, 0, (0, (0, 0, 0))),
        (101, 0, (0, (61, 25, 15))),
        (99, 0, (0, (61, 24, 14))),  # a sobra fica com o 1º
        (100, 100, (100, (0, 0, 0))),
    ],
)
def test_dividir(arrecadado, taxa, esperado):
    divisao = dividir(arrecadado, taxa, RATEIO)
    assert (divisao.taxa, divisao.premios) == esperado
    assert divisao.taxa + sum(divisao.premios) == arrecadado


@pytest.mark.parametrize(
    ("posicoes", "pagantes", "recebem"),
    [
        ((1, 2, 3, 4), {1, 2, 3, 4}, {1: 600, 2: 250, 3: 150}),
        # Quem não pagou é pulado, e o prêmio passa adiante.
        ((1, 2, 3, 4), {2, 3, 4}, {2: 600, 3: 250, 4: 150}),
        ((1, 2, 3, 4), {1, 3, 4}, {1: 600, 3: 250, 4: 150}),
        # Empates dividem os prêmios das posições que ocupam.
        ((1, 1, 3, 4), {1, 2, 3, 4}, {1: 425, 2: 425, 3: 150}),
        ((1, 2, 2, 4), {1, 2, 3, 4}, {1: 600, 2: 200, 3: 200}),
        ((1, 2, 3, 3), {1, 2, 3, 4}, {1: 600, 2: 250, 3: 75, 4: 75}),
        ((1, 1, 1, 1), {1, 2, 3, 4}, {1: 250, 2: 250, 3: 250, 4: 250}),
        # Só um dos empatados pagou.
        ((1, 1, 3, 4), {2, 3, 4}, {2: 600, 3: 250, 4: 150}),
        # Menos de três pagantes: o resto fica sem dono.
        ((1, 2, 3, 4), {4}, {4: 600}),
        ((1, 1, 3, 4), {1, 2}, {1: 425, 2: 425}),
        ((1, 2, 3, 4), set(), {}),
    ],
)
def test_premiar(posicoes, pagantes, recebem):
    assert premiar(linhas(*posicoes), pagantes, (600, 250, 150)) == recebem


def test_centavo_que_nao_divide_nao_se_perde():
    assert premiar(linhas(1, 1, 1), {1, 2, 3}, (50, 30, 21)) == {1: 34, 2: 34, 3: 33}


def test_soma_dos_premios_nunca_passa_do_arrecadado():
    sorteio = random.Random(5)
    for _ in range(500):
        posicoes, ultima = [], 1
        for lugar in range(1, sorteio.randint(1, 8) + 1):
            ultima = lugar if sorteio.random() < 0.6 else ultima
            posicoes.append(ultima)
        pessoas = range(1, len(posicoes) + 1)
        pagantes = {n for n in pessoas if sorteio.random() < 0.7}
        a = sorteio.randint(0, 100)
        b = sorteio.randint(0, 100 - a)
        divisao = dividir(
            len(pagantes) * sorteio.randint(1, 99999),
            sorteio.randint(0, 100),
            (a, b, 100 - a - b),
        )
        total = sum(premiar(linhas(*posicoes), pagantes, divisao.premios).values())
        assert total == sum(divisao.premios[: len(pagantes)])
        assert total + divisao.taxa <= divisao.arrecadado


# Rotas


@pytest.fixture
def publicados(monkeypatch) -> list[dict]:
    lista = []
    monkeypatch.setattr(eventos, "publicar", lista.append)
    return lista


@pytest.fixture
def rodada_limite(sessao):
    """Põe o jogo que marca o limite a tantas horas de agora."""

    def _marcar(horas: float, numero: int = 15) -> datetime:
        inicio = agora_utc() + timedelta(hours=horas)
        jogo = jogo_externo(numero, rodada=15, inicio=inicio)
        jogos_service.aplicar_jogos(sessao, [jogo], agora_utc())
        sessao.commit()
        return inicio

    return _marcar


@pytest.fixture
def com_valor(cliente, admin):
    corpo = PADRAO | {"inscricao_centavos": VALOR}
    assert cliente.put("/api/regras", json=corpo, headers=admin).is_success


@pytest.fixture
def acao(cliente, admin):
    def _acao(usuario_id: int, nome: str):
        return cliente.post(f"/api/pagamentos/{usuario_id}/{nome}", headers=admin)

    return _acao


def inscricao(cliente, cabecalho) -> dict:
    resposta = cliente.get("/api/inscricao", headers=cabecalho)
    assert resposta.is_success, resposta.text
    return resposta.json()


def auditadas(sessao) -> list[str]:
    return [
        a.value
        for a in sessao.scalars(select(Auditoria.acao).order_by(Auditoria.id))
        if a != "regras_alteradas"
    ]


def test_ciclo_completo(
    cliente, sessao, com_valor, admin, criar_conta, entrar, acao, publicados
):
    ana = criar_conta()
    eu = entrar()
    aviso = "/api/inscricao/aviso"
    inicial = inscricao(cliente, eu)
    assert (inicial["situacao"], inicial["pode_avisar"]) == ("pendente", True)
    assert inicial["inscricao_centavos"] == VALOR

    avisou = cliente.post(aviso, headers=eu).json()
    assert (avisou["situacao"], avisou["pode_avisar"]) == ("aguardando", False)
    assert cliente.post(aviso, headers=eu).json() == avisou  # tocar de novo não muda
    painel = cliente.get("/api/pagamentos", headers=admin).json()
    assert painel["pessoas"][0]["nome"] == "Ana"  # avisos primeiro
    assert (painel["total_pago_centavos"], painel["pendentes"]) == (0, 2)

    assert cliente.delete(aviso, headers=eu).json()["situacao"] == "pendente"
    assert acao(ana, "recusar").status_code == 409  # não há aviso
    cliente.post(aviso, headers=eu)
    assert acao(ana, "recusar").json()["situacao"] == "nao_encontrado"
    recusado = inscricao(cliente, eu)
    assert (recusado["situacao"], recusado["pode_avisar"]) == ("nao_encontrado", True)
    assert cliente.post(aviso, headers=eu).json()["situacao"] == "aguardando"

    pago = acao(ana, "confirmar").json()
    assert (pago["situacao"], pago["valor_centavos"]) == ("pago", VALOR)
    assert acao(ana, "confirmar").json() == pago  # repetir não muda nada
    assert acao(ana, "recusar").status_code == 409
    assert cliente.post(aviso, headers=eu).status_code == 409
    assert cliente.delete(aviso, headers=eu).status_code == 409
    painel = cliente.get("/api/pagamentos", headers=admin).json()
    assert [p["situacao"] for p in painel["pessoas"]] == ["pendente", "pago"]
    assert (painel["total_pago_centavos"], painel["total_pendente_centavos"]) == (
        VALOR,
        VALOR,
    )

    assert acao(ana, "desfazer").json()["situacao"] == "pendente"
    assert acao(ana, "desfazer").status_code == 409
    assert inscricao(cliente, eu)["avisou_em"] is None
    assert auditadas(sessao) == [
        "aviso_recusado",
        "pagamento_confirmado",
        "pagamento_desfeito",
    ]
    # O aviso às telas não diz quem pagou. Repetições não avisam de novo.
    assert publicados == [{"tipo": "pagamentos_atualizados"}] * 7


def test_confirmar_sem_aviso_e_historico(cliente, com_valor, admin, criar_conta, acao):
    ana = criar_conta()
    assert acao(ana, "confirmar").json()["situacao"] == "pago"
    registro = cliente.get("/api/auditoria", headers=admin).json()["itens"][0]
    assert (registro["acao"], registro["item_id"]) == ("pagamento_confirmado", ana)
    assert registro["antes"] == {"situacao": "pendente"}
    assert registro["depois"] == {"situacao": "pago", "valor_centavos": VALOR}


def test_sem_valor_definido(cliente, admin, criar_conta, entrar, acao):
    ana = criar_conta()
    eu = entrar()
    assert inscricao(cliente, eu)["pode_avisar"] is False
    assert cliente.post("/api/inscricao/aviso", headers=eu).status_code == 409
    assert "não foi definido" in acao(ana, "confirmar").json()["detail"]
    painel = cliente.get("/api/pagamentos", headers=admin).json()
    assert painel["total_pendente_centavos"] is None
    assert not any(p["pode_confirmar"] for p in painel["pessoas"])


# Limite para pagar


def test_limite_na_15a_rodada(
    cliente, com_valor, admin, criar_conta, entrar, acao, rodada_limite
):
    ana, bia = criar_conta(), criar_conta("bia@example.com", nome="Bia")
    limite = rodada_limite(1)
    regras = cliente.get("/api/regras", headers=admin).json()
    assert regras["rodada_limite_pagamento"] == 15
    assert datetime.fromisoformat(regras["pagamento_ate"]) == limite
    assert cliente.post("/api/inscricao/aviso", headers=entrar()).is_success

    rodada_limite(-1)  # o primeiro jogo da rodada já começou
    da_bia = entrar("bia@example.com")
    assert inscricao(cliente, da_bia)["pode_avisar"] is False
    r = cliente.post("/api/inscricao/aviso", headers=da_bia)
    assert (r.status_code, "prazo" in r.json()["detail"]) == (409, True)
    assert acao(bia, "confirmar").status_code == 409
    painel = cliente.get("/api/pagamentos", headers=admin).json()["pessoas"]
    assert {p["nome"]: p["pode_confirmar"] for p in painel}["Ana"] is True
    assert acao(ana, "confirmar").is_success  # avisou a tempo

    # O jogo foi remarcado: o limite acompanha a tabela.
    rodada_limite(48)
    assert acao(bia, "confirmar").is_success


@pytest.mark.parametrize("rodada", [None, 20])
def test_limite_muda_com_o_campeonato_em_andamento(
    cliente, sessao, com_valor, admin, criar_conta, acao, rodada_limite, rodada
):
    ana = criar_conta()
    rodada_limite(-1)
    futuro = jogo_externo(20, rodada=20, inicio=agora_utc() + timedelta(days=30))
    jogos_service.aplicar_jogos(sessao, [futuro], agora_utc())
    sessao.commit()
    corpo = PADRAO | {"inscricao_centavos": VALOR, "taxa": 5}
    assert cliente.put("/api/regras", json=corpo, headers=admin).status_code == 409
    assert acao(ana, "confirmar").status_code == 409

    url = "/api/regras/prazo-pagamento"
    r = cliente.put(url, json={"rodada": rodada}, headers=admin)
    assert (r.status_code, r.json()["rodada_limite_pagamento"]) == (200, rodada)
    assert (r.json()["pagamento_ate"] is None) == (rodada is None)
    assert r.json()["travado"] is True
    registro = cliente.get("/api/auditoria", headers=admin).json()["itens"][0]
    assert registro["antes"] == {"rodada_limite_pagamento": 15}
    assert registro["depois"] == {"rodada_limite_pagamento": rodada}
    assert acao(ana, "confirmar").is_success


def test_limite_invalido(cliente, admin):
    for corpo in ({}, {"rodada": 0}, {"rodada": 39}, {"rodada": 5, "outro": 1}):
        r = cliente.put("/api/regras/prazo-pagamento", json=corpo, headers=admin)
        assert r.status_code == 422, corpo


# Ligação com regras e participantes


def test_valor_trava_com_pagamento_confirmado(
    cliente, com_valor, admin, criar_conta, acao
):
    ana = criar_conta()
    acao(ana, "confirmar")
    novo = PADRAO | {"inscricao_centavos": 20000}
    r = cliente.put("/api/regras", json=novo, headers=admin)
    assert (r.status_code, "Desfaça" in r.json()["detail"]) == (409, True)
    # As outras regras continuam livres.
    outra = PADRAO | {"inscricao_centavos": VALOR, "taxa": 5}
    assert cliente.put("/api/regras", json=outra, headers=admin).is_success
    acao(ana, "desfazer")
    assert cliente.put("/api/regras", json=novo, headers=admin).is_success


def test_quem_sai_do_bolao(cliente, com_valor, admin, criar_conta, entrar, acao):
    ana, bia = criar_conta(), criar_conta("bia@example.com", nome="Bia")
    acao(ana, "confirmar")

    def editar(usuario, **mudancas):
        url = f"/api/participantes/{usuario}"
        return cliente.patch(url, json=mudancas, headers=admin)

    assert editar(ana, participa=False).status_code == 409
    assert editar(ana, ativo=False).is_success
    assert editar(bia, ativo=False).is_success
    painel = cliente.get("/api/pagamentos", headers=admin).json()
    # Quem pagou e saiu continua no arrecadado. Quem não pagou sai do pendente.
    assert {p["nome"]: p["situacao"] for p in painel["pessoas"]}.get("Bia") is None
    assert (painel["pagos"], painel["pendentes"]) == (1, 1)

    caio = criar_conta("caio@example.com", nome="Caio")
    eu = entrar("caio@example.com")
    assert editar(caio, participa=False).is_success
    assert inscricao(cliente, eu)["situacao"] is None
    assert cliente.post("/api/inscricao/aviso", headers=eu).status_code == 409
    assert acao(caio, "confirmar").status_code == 409
    assert acao(999, "confirmar").status_code == 404


def test_dois_administradores_confirmam_juntos(sessao, com_valor, criar_conta, acao):
    ana = criar_conta()
    with ThreadPoolExecutor(6) as grupo:
        respostas = list(grupo.map(lambda _: acao(ana, "confirmar"), range(6)))
    assert {r.status_code for r in respostas} == {200}
    assert len({r.json()["pago_em"] for r in respostas}) == 1
    assert auditadas(sessao) == ["pagamento_confirmado"]


def test_confirmar_e_tirar_do_bolao_juntos(
    cliente, sessao, com_valor, admin, criar_conta, acao
):
    """Um dos dois vence: ninguém fica fora do bolão com pagamento confirmado."""
    ids = [criar_conta(f"p{n}@example.com", nome=f"P{n}") for n in range(5)]
    tarefas = [(i, nome) for i in ids for nome in ("confirmar", "sair")]

    def fazer(tarefa):
        usuario, nome = tarefa
        if nome == "confirmar":
            return usuario, acao(usuario, nome).status_code
        url = f"/api/participantes/{usuario}"
        r = cliente.patch(url, json={"participa": False}, headers=admin)
        return usuario, r.status_code

    with ThreadPoolExecutor(5) as grupo:
        respostas = list(grupo.map(fazer, tarefas))
    for usuario in ids:
        assert sorted(c for i, c in respostas if i == usuario) == [200, 409]


# Prêmios


def test_premio_no_ranking(
    cliente, sessao, com_valor, admin, criar_conta, entrar, acao
):
    criar_conta()
    bia = criar_conta("bia@example.com", nome="Bia")
    agora = agora_utc()
    acao(bia, "confirmar")

    def ranking(consulta=""):
        r = cliente.get(f"/api/ranking{consulta}", headers=entrar()).json()
        return {x["pessoa"]["nome"]: x["premio_centavos"] for x in r["linhas"]}

    futuro = jogo_externo(1, inicio=agora + timedelta(hours=1))
    jogos_service.aplicar_jogos(sessao, [futuro], agora)
    sessao.commit()
    assert set(ranking().values()) == {None}  # ninguém pontuou ainda
    cliente.put(
        "/api/palpites",
        json={"palpites": [{"jogo_id": 1, "gols_mandante": 1, "gols_visitante": 0}]},
        headers=entrar(),
    )
    ao_vivo = jogo_externo(
        1,
        inicio=agora - timedelta(hours=1),
        estado=EstadoJogo.AO_VIVO,
        gols_mandante=1,
        gols_visitante=0,
    )
    jogos_service.aplicar_jogos(sessao, [ao_vivo], agora)
    sessao.commit()
    # Ana lidera, mas não pagou: o 1º prêmio é da Bia.
    esperado = {"Ana": None, "Bia": 9000}
    assert {n: v for n, v in ranking().items() if n in esperado} == esperado
    assert set(ranking("?visao=definitivo").values()) == {None}
    assert set(ranking("?rodada=1").values()) == {None}

    premios = cliente.get("/api/premios", headers=entrar()).json()
    assert [p["valor_centavos"] for p in premios["premios"]] == [9000, 3750, 2250]
    assert (premios["pagantes"], premios["sem_dono_centavos"]) == (1, 6000)
    cliente.post("/api/inscricao/aviso", headers=entrar())
    assert cliente.get("/api/premios", headers=entrar()).json() == premios  # RN11


def test_participante_nao_ve_nem_muda_os_outros(
    cliente, sessao, com_valor, criar_conta, entrar
):
    ana = criar_conta()
    eu = entrar()
    assert cliente.get("/api/pagamentos", headers=eu).status_code == 403
    for nome in ("confirmar", "recusar", "desfazer"):
        r = cliente.post(f"/api/pagamentos/{ana}/{nome}", headers=eu)
        assert r.status_code == 403
    corpo = {"rodada": None}
    r = cliente.put("/api/regras/prazo-pagamento", json=corpo, headers=eu)
    assert r.status_code == 403
    assert sessao.scalar(select(func.count(Auditoria.id))) == 1  # só o valor
