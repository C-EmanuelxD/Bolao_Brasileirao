from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.tempo import agora_utc
from app.main import app
from app.modules.auditoria.models import Acao, Auditoria
from app.modules.auth.models import Perfil, Usuario
from app.modules.bolao.models import Regras
from app.modules.bolao.service import PADRAO
from app.modules.homologacao import service
from app.modules.homologacao.models import Resultado, ResultadoLinha
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Clube, Jogo
from app.modules.pagamentos.models import Pagamento
from app.modules.palpites.models import Palpite, PalpiteCampeao
from app.modules.sincronizacao import service as sincronizacao
from app.modules.sincronizacao.eventos import eventos
from app.modules.sincronizacao.models import Origem, Sincronizacao, Tipo
from app.services.email.base import FalhaEnvio
from app.services.email.brevo import obter_email
from app.services.resultados.base import (
    EstadoJogo,
    FonteIndisponivel,
    LinhaClassificacao,
)
from tests.conftest import jogo_externo

E = EstadoJogo
VALOR = 10000
URL = "/api/homologacao"


def tabela(*jogos: int) -> list[LinhaClassificacao]:
    """O Clube 2 é o líder. Cada número é a quantidade de jogos de um clube."""
    return [
        LinhaClassificacao(f"clube-{n + 2}", n + 1, 9 - n, j, 0, 0, 0, 0, 0)
        for n, j in enumerate(jogos)
    ]


@pytest.fixture
def publicados(monkeypatch) -> list[dict]:
    lista = []
    monkeypatch.setattr(eventos, "publicar", lista.append)
    return lista


@pytest.fixture
def jogar(sessao):
    """Muda um jogo como se viesse da API."""

    def _jogar(numero, estado=E.ENCERRADO, casa=None, fora=None, dias=3):
        externo = jogo_externo(
            numero,
            inicio=agora_utc() - timedelta(days=dias),
            estado=estado,
            gols_mandante=casa,
            gols_visitante=fora,
        )
        jogos_service.aplicar_jogos(sessao, [externo], agora_utc())
        sessao.commit()

    return _jogar


@pytest.fixture
def pagar(sessao):
    def _pagar(*usuarios):
        agora = agora_utc()
        for usuario_id in usuarios:
            sessao.add(
                Pagamento(usuario_id=usuario_id, pago_em=agora, valor_centavos=VALOR)
            )
        sessao.commit()

    return _pagar


@pytest.fixture
def pessoas(admin, criar_conta, sessao) -> dict[str, int]:
    ids = {
        nome: criar_conta(f"{nome.lower()}@example.com", nome=nome)
        for nome in ("Ana", "Bia", "Caio")
    }
    ids["Admin"] = sessao.scalar(select(Usuario.id).where(Usuario.nome == "Admin"))
    return ids


@pytest.fixture
def fim(sessao, monkeypatch, pessoas, jogar, pagar) -> dict[str, int]:
    """Campeonato de 2 jogos, terminado.

    Bia vence com 10 + 50 do campeão, mas não pagou. Ana tem 30. Admin e Caio, zero.
    """
    monkeypatch.setattr(service, "TOTAL_DE_JOGOS", 2)
    jogar(1, casa=2, fora=1)
    jogar(2, casa=0, fora=0)
    agora = agora_utc()
    jogos_service.aplicar_classificacao(sessao, tabela(1, 1, 1, 1), agora)
    regras = PADRAO | {"inscricao_centavos": VALOR}
    sessao.add(
        Regras(id=1, rodada_limite_pagamento=None, atualizado_em=agora, **regras)
    )
    quando = {"versao": 1, "criado_em": agora, "atualizado_em": agora}
    placares = {"Ana": [(2, 1), (0, 0)], "Bia": [(1, 0), (1, 1)]}
    for nome, palpites in placares.items():
        for jogo_id, (casa, fora) in enumerate(palpites, 1):
            sessao.add(
                Palpite(
                    usuario_id=pessoas[nome],
                    jogo_id=jogo_id,
                    gols_mandante=casa,
                    gols_visitante=fora,
                    **quando,
                )
            )
    for nome, clube in (("Bia", 2), ("Caio", 3)):
        sessao.add(
            PalpiteCampeao(
                usuario_id=pessoas[nome], clube_id=clube_id(sessao, clube), **quando
            )
        )
    sessao.commit()
    pagar(pessoas["Ana"], pessoas["Caio"], pessoas["Admin"])
    return pessoas


def clube_id(sessao, numero: int) -> int:
    return sessao.scalar(select(Clube.id).where(Clube.externo_id == f"clube-{numero}"))


@pytest.fixture
def conferir(cliente, admin):
    def _conferir(campeao_id=None) -> dict:
        consulta = {"campeao_id": campeao_id} if campeao_id else {}
        r = cliente.get(URL, params=consulta, headers=admin)
        assert r.is_success, r.text
        return r.json()

    return _conferir


@pytest.fixture
def homologar(cliente, admin, conferir):
    """Confere e publica, como a tela faz."""

    def _homologar(campeao_id=None, **mudancas):
        visto = conferir(campeao_id)
        corpo = {
            "campeao_id": visto["campeao"]["id"] if visto["campeao"] else 1,
            "codigo": visto["codigo"] or "sem codigo",
        }
        return cliente.post(URL, json=corpo | mudancas, headers=admin)

    return _homologar


@pytest.fixture
def reabrir(cliente, admin):
    def _reabrir(motivo="placar errado"):
        return cliente.post(f"{URL}/reabrir", json={"motivo": motivo}, headers=admin)

    return _reabrir


def tipos(itens) -> list[str]:
    return [i["tipo"] for i in itens]


def resumo(linhas) -> list[tuple]:
    return [
        (x["posicao"], x["pessoa"]["nome"], x["total"], x["premio_centavos"])
        for x in linhas
    ]


CLASSIFICACAO = [
    (1, "Bia", 60, None),
    (2, "Ana", 30, 18000),
    (3, "Admin", 0, 6000),
    (3, "Caio", 0, 6000),
]


# Caminho completo


def test_conferir_publicar_e_ver_o_resultado(
    cliente, sessao, fim, admin, entrar, conferir, homologar, publicados, correio
):
    ana = entrar()
    antes = cliente.get("/api/resultado", headers=ana).json()
    assert (antes["homologado_em"], antes["podio"], antes["premios"]) == (
        None,
        [],
        None,
    )

    visto = conferir()
    assert (visto["pode_homologar"], visto["bloqueios"]) == (True, [])
    assert (visto["jogos_cadastrados"], visto["jogos_concluidos"]) == (2, 2)
    assert visto["campeao"] == visto["campeao_sugerido"]
    assert visto["exige_motivo"] is False
    assert [p["nome"] for p in visto["acertaram_campeao"]] == ["Bia"]
    assert resumo(visto["linhas"]) == CLASSIFICACAO
    assert conferir()["codigo"] == visto["codigo"]
    assert sessao.scalar(select(func.count(Resultado.id))) == 0  # nada foi gravado
    assert publicados == []

    r = homologar()
    assert r.status_code == 200, r.text
    assert publicados == [{"tipo": "resultado_atualizado"}]
    assert r.json()["minha_linha"]["posicao"] == 3

    depois = cliente.get("/api/resultado", headers=ana).json()
    assert depois["homologado_em"] is not None
    assert depois["campeao"]["nome"] == "Clube 2"
    assert [p["nome"] for p in depois["acertaram_campeao"]] == ["Bia"]
    assert resumo(depois["podio"]) == CLASSIFICACAO  # empate no 3º: quatro pessoas
    assert [x["pessoa"]["nome"] for x in depois["premiados"]] == [
        "Ana",
        "Admin",
        "Caio",
    ]
    assert depois["participantes"] == 4
    assert (depois["minha_linha"]["posicao"], depois["minha_linha"]["total"]) == (2, 30)
    assert depois["premios"]["sem_dono_centavos"] == 0

    [registro] = cliente.get("/api/auditoria", headers=admin).json()["itens"]
    assert (registro["acao"], registro["antes"]) == ("resultado_homologado", None)
    assert registro["depois"] == {
        "campeao_id": depois["campeao"]["id"],
        "vencedores": [fim["Bia"]],
        "premios_centavos": {
            str(fim["Ana"]): 18000,
            str(fim["Admin"]): 6000,
            str(fim["Caio"]): 6000,
        },
    }
    assert len(correio.enviados) == 4
    assert all("Bia venceu o bolão, com 60 pontos" in t for _, t in correio.enviados)


def test_ranking_passa_a_ser_o_publicado(cliente, fim, admin, homologar):
    def ranking(consulta=""):
        return cliente.get(f"/api/ranking{consulta}", headers=admin).json()

    antes = ranking()
    assert (antes["provisorio"], antes["homologado_em"]) == (True, None)
    assert ranking("?visao=definitivo")["linhas"][0]["pessoa"]["nome"] == "Ana"
    assert homologar().is_success

    agora = ranking()
    assert (agora["provisorio"], agora["bonus_a_disputar"]) == (False, 0)
    assert agora["homologado_em"] is not None
    assert resumo(agora["linhas"]) == CLASSIFICACAO == resumo(antes["linhas"])
    bia = agora["linhas"][0]
    assert (bia["definitivos"], bia["provisorios"], bia["bonus_campeao"]) == (10, 0, 50)
    # O bônus deixou de ser provisório, então as duas visões são iguais.
    assert ranking("?visao=definitivo")["linhas"] == agora["linhas"]
    pessoa = cliente.get(f"/api/ranking/{fim['Bia']}", headers=admin).json()
    assert (pessoa["geral"], pessoa["provisorio"]) == (bia, False)
    assert len(ranking("?rodada=1")["linhas"]) == 4


# Bloqueios


def aguardando(sessao, usuario_id):
    sessao.add(Pagamento(usuario_id=usuario_id, avisou_em=agora_utc()))
    sessao.commit()


@pytest.mark.parametrize(
    ("estado", "esperado"),
    [
        (E.AO_VIVO, ["jogos_pendentes"]),
        (E.INTERVALO, ["jogos_pendentes"]),
        (E.INTERROMPIDO, ["jogos_pendentes"]),
        (E.ADIADO, ["jogos_pendentes"]),
        (E.CANCELADO, ["cancelamento_a_confirmar"]),
    ],
)
def test_jogo_em_aberto_impede(
    sessao, fim, jogar, conferir, homologar, estado, esperado
):
    com_placar = (E.AO_VIVO, E.INTERVALO, E.INTERROMPIDO)
    placar = (0, 0) if estado in com_placar else (None, None)
    jogar(2, estado, *placar)
    visto = conferir()
    assert (tipos(visto["bloqueios"]), visto["codigo"]) == (esperado, None)
    [bloqueio] = visto["bloqueios"]
    assert ([j["id"] for j in bloqueio["jogos"]], bloqueio["total"]) == ([2], 1)
    r = homologar()
    assert (r.status_code, bloqueio["mensagem"] in r.json()["detail"]) == (409, True)
    assert sessao.scalar(select(func.count(Resultado.id))) == 0


def test_encerrado_sem_placar_impede(sessao, fim, conferir):
    sessao.get(Jogo, 2).gols_mandante = None
    sessao.commit()
    assert tipos(conferir()["bloqueios"]) == ["encerrado_sem_placar"]


@pytest.mark.parametrize(
    ("total", "esperado"), [(3, "jogos_nao_importados"), (1, "jogos_repetidos")]
)
def test_quantidade_de_jogos(fim, conferir, monkeypatch, total, esperado):
    monkeypatch.setattr(service, "TOTAL_DE_JOGOS", total)
    [bloqueio] = conferir()["bloqueios"]
    assert (bloqueio["tipo"], bloqueio["total"]) == (esperado, 1)


def test_total_real_e_de_380_jogos():
    assert service.TOTAL_DE_JOGOS == 380


def test_jogo_cancelado_e_confirmado_nao_impede(
    cliente, fim, admin, jogar, conferir, homologar
):
    jogar(2, E.CANCELADO)
    corpo = {"estado": "cancelado", "motivo": "não será jogado"}
    r = cliente.put("/api/jogos/2/correcao", json=corpo, headers=admin)
    assert r.is_success
    assert conferir()["bloqueios"] == []
    assert homologar().is_success


@pytest.mark.parametrize("ativo", [True, False])
@pytest.mark.parametrize("resposta", ["confirmar", "recusar"])
def test_ja_paguei_sem_resposta_impede(
    cliente, sessao, fim, admin, conferir, homologar, resposta, ativo
):
    bia = fim["Bia"]
    aguardando(sessao, bia)
    if not ativo:  # quem saiu também precisa de resposta, e aparece na lista
        url = f"/api/participantes/{bia}"
        assert cliente.patch(url, json={"ativo": False}, headers=admin).is_success
    [bloqueio] = conferir()["bloqueios"]
    assert bloqueio["tipo"] == "aviso_de_pagamento"
    assert [p["nome"] for p in bloqueio["pessoas"]] == ["Bia"]
    painel = cliente.get("/api/pagamentos", headers=admin).json()["pessoas"]
    assert painel[0]["nome"] == "Bia"

    assert cliente.post(f"/api/pagamentos/{bia}/{resposta}", headers=admin).is_success
    assert homologar().is_success
    [primeira, *_] = conferir()["linhas"]
    esperado = 24000 if resposta == "confirmar" else None  # 60% de 4 inscrições
    assert primeira["premio_centavos"] == esperado


# Campeão


def test_campeao_diferente_do_sugerido_exige_motivo(
    sessao, fim, cliente, admin, conferir, homologar
):
    outro = clube_id(sessao, 3)
    visto = conferir(outro)
    assert (visto["exige_motivo"], visto["campeao"]["nome"]) == (True, "Clube 3")
    assert visto["campeao_sugerido"]["nome"] == "Clube 2"
    # O bônus vai para Caio, e a classificação muda.
    assert [x["pessoa"]["nome"] for x in visto["linhas"]] == [
        "Caio",
        "Ana",
        "Bia",
        "Admin",
    ]
    r = homologar(outro)
    assert (r.status_code, "Explique" in r.json()["detail"]) == (422, True)
    assert homologar(outro, motivo="decisão da CBF").is_success
    registro = cliente.get("/api/auditoria", headers=admin).json()["itens"][0]
    assert registro["motivo"] == "decisão da CBF"
    # O ranking usa o campeão confirmado, e não o líder da tabela.
    ranking = cliente.get("/api/ranking", headers=admin).json()
    assert ranking["linhas"][0]["pessoa"]["nome"] == "Caio"


def test_tabela_incompleta_pede_a_escolha(sessao, fim, conferir, homologar):
    # A sincronização não aceita tabela menor. Aqui, a API nunca mandou a completa.
    jogos_service.repository.substituir_classificacao(sessao, [])
    jogos_service.aplicar_classificacao(sessao, tabela(1, 1, 1, 0), agora_utc())
    sessao.commit()
    visto = conferir()
    assert tipos(visto["bloqueios"]) == ["campeao_indefinido"]
    assert (visto["campeao"], visto["campeao_sugerido"]) == (None, None)
    assert all(x["bonus_campeao"] == 0 for x in visto["linhas"])
    escolhido = clube_id(sessao, 2)
    assert conferir(escolhido)["exige_motivo"] is True
    assert homologar(escolhido).status_code == 422
    assert homologar(escolhido, motivo="tabela da CBF").is_success


def test_clube_inexistente(cliente, fim, admin):
    r = cliente.get(URL, params={"campeao_id": 999}, headers=admin)
    assert r.status_code == 404
    corpo = {"campeao_id": 999, "codigo": "x"}
    assert cliente.post(URL, json=corpo, headers=admin).status_code == 404


# Avisos


def test_avisos_nao_impedem(cliente, sessao, fim, admin, jogar, conferir, homologar):
    assert tipos(conferir()["avisos"]) == ["inscricoes_pendentes"]
    [pendente] = conferir()["avisos"]
    assert [p["nome"] for p in pendente["pessoas"]] == ["Bia"]

    corpo = {
        "estado": "encerrado",
        "gols_mandante": 3,
        "gols_visitante": 1,
        "motivo": "súmula",
    }
    assert cliente.put("/api/jogos/1/correcao", json=corpo, headers=admin).is_success
    jogar(2, casa=0, fora=0, dias=0.5)
    avisos = {a["tipo"]: a for a in conferir()["avisos"]}
    assert avisos.keys() == {
        "inscricoes_pendentes",
        "placar_divergente",
        "jogo_recente",
    }
    assert [j["id"] for j in avisos["placar_divergente"]["jogos"]] == [1]
    assert [j["id"] for j in avisos["jogo_recente"]["jogos"]] == [2]
    assert homologar().is_success


def test_premio_sem_dono_e_so_mostrado(
    cliente, sessao, fim, admin, conferir, homologar
):
    for nome in ("Caio", "Admin"):
        sessao.delete(sessao.get(Pagamento, fim[nome]))
    sessao.commit()
    aviso = conferir()["avisos"][-1]
    # Só Ana pagou: recebe 60%, e os outros 40% ficam sem dono.
    assert (aviso["tipo"], aviso["valor_centavos"]) == ("premio_sem_dono", 4000)
    assert homologar().is_success
    resultado = cliente.get("/api/resultado", headers=admin).json()
    assert resumo(resultado["premiados"]) == [(2, "Ana", 30, 6000)]
    assert resultado["premios"]["sem_dono_centavos"] == 4000


def test_ninguem_pagou(cliente, sessao, fim, admin, homologar):
    for pagamento in sessao.scalars(select(Pagamento)):
        sessao.delete(pagamento)
    sessao.commit()
    assert homologar().is_success
    resultado = cliente.get("/api/resultado", headers=admin).json()
    assert (resultado["premiados"], resultado["premios"]["arrecadado_centavos"]) == (
        [],
        0,
    )


def test_empate_no_primeiro_lugar(sessao, fim, pagar, homologar, correio):
    for palpite in sessao.scalars(select(Palpite)):
        sessao.delete(palpite)
    sessao.delete(sessao.get(PalpiteCampeao, fim["Bia"]))
    sessao.commit()
    pagar(fim["Bia"])
    r = homologar().json()
    # Quatro empatados em zero dividem os três prêmios.
    assert {x["posicao"] for x in r["podio"]} == {1}
    assert [x["premio_centavos"] for x in r["podio"]] == [10000] * 4
    assert "Admin, Ana, Bia e Caio venceram o bolão" in correio.enviados[0][1]


# Confirmação do que foi visto


def test_resultado_que_mudou_pede_nova_conferencia(
    cliente, sessao, fim, admin, conferir, jogar
):
    visto = conferir()
    corpo = {"campeao_id": visto["campeao"]["id"], "codigo": visto["codigo"]}
    jogar(2, casa=1, fora=1)  # a API corrigiu o placar
    r = cliente.post(URL, json=corpo, headers=admin)
    assert (r.status_code, "Confira de novo" in r.json()["detail"]) == (409, True)
    # O código vale para um campeão só.
    outro = corpo | {"campeao_id": clube_id(sessao, 3), "motivo": "engano"}
    assert cliente.post(URL, json=outro, headers=admin).status_code == 409
    corpo["codigo"] = conferir()["codigo"]
    assert cliente.post(URL, json=corpo, headers=admin).is_success


@pytest.mark.parametrize(
    "corpo", [{}, {"campeao_id": 1}, {"codigo": "x"}, {"campeao_id": 0, "codigo": "x"}]
)
def test_corpo_invalido(cliente, fim, admin, corpo):
    assert cliente.post(URL, json=corpo, headers=admin).status_code == 422


# Trava


def test_nada_muda_depois_de_publicado(cliente, fim, admin, entrar, homologar):
    convite = cliente.post("/api/convites", json={}, headers=admin).json()["link"]
    assert homologar().is_success
    bia, eu = fim["Bia"], entrar("bia@example.com")
    placar = {"estado": "encerrado", "gols_mandante": 5, "gols_visitante": 0}
    motivo = {"motivo": "teste"}
    cadastro = {
        "token": convite.split("#")[1],
        "nome": "Duda",
        "email": "duda@example.com",
        "senha": "senha-correta",
    }
    recusadas = [
        ("PUT", "/api/jogos/1/correcao", placar | motivo, admin),
        ("POST", "/api/jogos/1/correcao/previa", placar, admin),
        ("POST", "/api/jogos/1/correcao/desfazer", motivo, admin),
        ("PUT", "/api/regras", PADRAO, admin),
        ("PUT", "/api/regras/prazo-pagamento", {"rodada": 3}, admin),
        ("POST", f"/api/pagamentos/{bia}/confirmar", None, admin),
        ("POST", f"/api/pagamentos/{bia}/recusar", None, admin),
        ("POST", f"/api/pagamentos/{fim['Ana']}/desfazer", None, admin),
        ("PATCH", f"/api/participantes/{bia}", {"participa": False}, admin),
        ("POST", "/api/inscricao/aviso", None, eu),
        ("DELETE", "/api/inscricao/aviso", None, eu),
        ("POST", "/api/auth/cadastro", cadastro, None),
    ]
    for metodo, url, corpo, cabecalho in recusadas:
        r = cliente.request(metodo, url, json=corpo, headers=cabecalho)
        assert (r.status_code, "já foi publicado" in r.json()["detail"]) == (
            409,
            True,
        ), (url, r.text)
    assert homologar().status_code == 409  # publicar de novo
    assert cliente.get("/api/inscricao", headers=eu).json()["pode_avisar"] is False
    painel = cliente.get("/api/pagamentos", headers=admin).json()["pessoas"]
    assert not any(p["pode_confirmar"] for p in painel)


def test_contas_continuam_livres_e_o_resultado_nao_muda(
    cliente, fim, admin, criar_conta, homologar, conferir
):
    homologar()
    antes = cliente.get("/api/resultado", headers=admin).json()

    def editar(quem, **mudancas):
        url = f"/api/participantes/{fim[quem]}"
        return cliente.patch(url, json=mudancas, headers=admin)

    assert editar("Bia", nome="Bianca", email="bianca@example.com").is_success
    assert editar("Caio", ativo=False).is_success
    zona = cliente.patch("/api/clubes/1/zona", json={"zona": None}, headers=admin)
    assert zona.is_success
    criar_conta("nova@example.com", nome="Nova")  # conta criada por fora

    depois = cliente.get("/api/resultado", headers=admin).json()
    trocado = str(antes["podio"]).replace("'Bia'", "'Bianca'")
    assert str(depois["podio"]) == trocado
    assert depois["participantes"] == 4
    ranking = cliente.get("/api/ranking", headers=admin).json()["linhas"]
    assert [x["pessoa"]["nome"] for x in ranking] == ["Bianca", "Ana", "Admin", "Caio"]
    assert len(conferir()["linhas"]) == 4


# Reabertura


def test_reabrir_corrigir_e_publicar_outro_vencedor(
    cliente, sessao, fim, admin, homologar, reabrir, conferir, publicados
):
    assert reabrir().status_code == 409  # nada publicado
    homologar()
    assert cliente.post(f"{URL}/reabrir", json={}, headers=admin).status_code == 422
    publicada = conferir()
    assert (publicada["pode_homologar"], publicada["bloqueios"]) == (False, [])
    assert publicada["homologado_em"] is not None
    assert resumo(publicada["linhas"]) == CLASSIFICACAO

    r = reabrir("campeão errado")
    assert (r.status_code, r.json()["homologado_em"]) == (200, None)
    assert r.json()["pode_homologar"] is True
    assert sessao.scalar(select(func.count(ResultadoLinha.usuario_id))) == 0
    resultado = cliente.get("/api/resultado", headers=admin).json()
    assert resultado["homologado_em"] is None
    registro = cliente.get("/api/auditoria", headers=admin).json()["itens"][0]
    assert (registro["acao"], registro["motivo"]) == (
        "resultado_reaberto",
        "campeão errado",
    )
    assert registro["antes"]["vencedores"] == [fim["Bia"]]

    corpo = {
        "estado": "encerrado",
        "gols_mandante": 0,
        "gols_visitante": 3,
        "motivo": "súmula",
    }
    assert cliente.put("/api/jogos/1/correcao", json=corpo, headers=admin).is_success
    outro = clube_id(sessao, 3)
    assert homologar(outro, motivo="punição").is_success
    podio = cliente.get("/api/resultado", headers=admin).json()["podio"]
    # Caio tem só o bônus. Ana e Bia perderam os pontos do jogo 1.
    assert [(x["pessoa"]["nome"], x["total"]) for x in podio] == [
        ("Caio", 50),
        ("Ana", 15),
        ("Bia", 5),
    ]
    acoes = list(sessao.scalars(select(Auditoria.acao).order_by(Auditoria.id)))
    assert acoes == [
        Acao.RESULTADO_HOMOLOGADO,
        Acao.RESULTADO_REABERTO,
        Acao.RESULTADO_CORRIGIDO,
        Acao.RESULTADO_HOMOLOGADO,
    ]
    assert publicados.count({"tipo": "resultado_atualizado"}) == 3


# Busca na API


def test_busca_para_com_o_resultado_publicado(
    cliente, fabrica, fonte, sessao, fim, homologar, reabrir
):
    # A última busca falhou, e ainda assim a tela não deve dizer que há problema.
    agora = agora_utc()
    sessao.add(
        Sincronizacao(
            tipo=Tipo.TABELA,
            origem=Origem.AGENDADOR,
            inicio=agora - timedelta(hours=8),
            fim=agora,
            sucesso=False,
            erro="fora do ar",
        )
    )
    sessao.commit()
    assert cliente.get("/api/sincronizacao").json()["funcionando"] is False
    homologar()
    fonte.jogos = [jogo_externo(1, estado=E.ENCERRADO, gols_mandante=9)]
    for origem in Origem:
        for forcar in (False, True):
            r = sincronizacao.sincronizar(fabrica, fonte, origem, forcar)
            assert r is None
    assert fonte.chamadas == []
    situacao = cliente.get("/api/sincronizacao").json()
    assert (situacao["funcionando"], situacao["erro"]) == (True, None)

    reabrir()
    fonte.erro = FonteIndisponivel("fora do ar")
    sincronizacao.sincronizar(fabrica, fonte, Origem.AGENDADOR, True)
    assert fonte.chamadas == ["tabela"]
    assert cliente.get("/api/sincronizacao").json()["funcionando"] is False


def test_busca_em_andamento_adia_a_publicacao(fabrica, fim, homologar):
    with fabrica() as outra:
        assert sincronizacao.travar(outra)
        r = homologar()
        assert (r.status_code, "Tente de novo" in r.json()["detail"]) == (409, True)
    assert homologar().is_success


# Ao mesmo tempo


def test_dois_administradores_publicam_juntos(
    cliente, sessao, fim, admin, conferir, correio
):
    visto = conferir()
    corpo = {"campeao_id": visto["campeao"]["id"], "codigo": visto["codigo"]}
    with ThreadPoolExecutor(5) as grupo:
        respostas = list(
            grupo.map(lambda _: cliente.post(URL, json=corpo, headers=admin), range(5))
        )
    assert sorted(r.status_code for r in respostas) == [200] + [409] * 4
    assert sessao.scalar(select(func.count(Auditoria.id))) == 1
    assert len(correio.enviados) == 4


@pytest.mark.parametrize("rodada", range(4))
def test_correcao_e_publicacao_juntas(cliente, sessao, fim, admin, conferir, rodada):
    """Uma das duas vence: o publicado nunca difere dos placares gravados."""
    visto = conferir()
    corpo = {"campeao_id": visto["campeao"]["id"], "codigo": visto["codigo"]}
    placar = {"estado": "encerrado", "gols_mandante": 0, "gols_visitante": 3}

    def fazer(qual):
        if qual == "publicar":
            return cliente.post(URL, json=corpo, headers=admin).status_code
        url = "/api/jogos/1/correcao"
        dados = placar | {"motivo": "súmula"}
        return cliente.put(url, json=dados, headers=admin).status_code

    ordem = ["publicar", "corrigir"] if rodada % 2 else ["corrigir", "publicar"]
    with ThreadPoolExecutor(2) as grupo:
        respostas = dict(zip(ordem, grupo.map(fazer, ordem), strict=True))
    assert sorted(respostas.values()) == [200, 409]
    publicado = respostas["publicar"] == 200
    assert (sessao.get(Jogo, 1).gols_mandante == 2) == publicado


# E-mail


def test_falha_de_email_nao_desfaz(cliente, fim, admin, homologar, correio):
    tentativas = []

    def enviar(para, assunto, texto):
        tentativas.append(para)
        raise FalhaEnvio("fora do ar")

    correio.enviar = enviar
    assert homologar().is_success
    assert len(tentativas) == 4  # uma falha não impede as outras tentativas
    resultado = cliente.get("/api/resultado", headers=admin).json()
    assert resultado["homologado_em"] is not None


def test_sem_servico_de_email(fim, homologar):
    app.dependency_overrides[obter_email] = lambda: None
    assert homologar().is_success


def test_email_so_para_quem_participa_e_esta_ativo(
    sessao, fim, criar_conta, homologar, correio
):
    organiza = criar_conta("organiza@example.com", Perfil.ADMIN, "Organiza")
    sessao.get(Usuario, organiza).participa = False
    sessao.get(Usuario, fim["Caio"]).ativo = False
    sessao.commit()
    homologar()
    assert {para for para, _ in correio.enviados} == {
        "admin@example.com",
        "ana@example.com",
        "bia@example.com",
    }
