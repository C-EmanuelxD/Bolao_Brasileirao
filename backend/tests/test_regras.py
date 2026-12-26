import pytest

from app.core.tempo import agora_utc
from app.modules.bolao.pontuacao import Faixa, Placar, acertou_resultado, pontuar
from app.modules.bolao.service import PADRAO
from app.modules.jogos import service as jogos_service
from app.modules.sincronizacao.eventos import eventos
from tests.conftest import jogo_externo

FAIXAS = {Faixa.PLACAR_EXATO: 15, Faixa.RESULTADO: 5}

# Pontuação


@pytest.mark.parametrize(
    ("palpite", "placar", "pontos"),
    [
        ((2, 1), (2, 1), 15),
        # Só o vencedor: saldo e gols de um time não contam a mais.
        ((3, 2), (2, 1), 5),
        ((2, 0), (2, 1), 5),
        ((3, 0), (2, 1), 5),
        ((1, 1), (2, 1), 0),
        ((0, 2), (2, 1), 0),
        # Vitória do visitante.
        ((1, 2), (1, 2), 15),
        ((0, 1), (1, 2), 5),
        ((0, 3), (1, 2), 5),
        ((2, 1), (1, 2), 0),  # os mesmos números, mas trocados
        # Empate.
        ((0, 0), (0, 0), 15),
        ((0, 0), (1, 1), 5),
        ((1, 0), (1, 1), 0),
    ],
)
def test_pontuacao(palpite, placar, pontos):
    assert pontuar(FAIXAS, Placar(*palpite), Placar(*placar))[1] == pontos


def test_faixa_desligada_cai_na_proxima():
    exato = Placar(2, 1)
    esperadas = list(Faixa)
    faixas = dict(FAIXAS)
    for faixa in esperadas:
        assert pontuar(faixas, exato, exato) == (faixa, FAIXAS[faixa])
        faixas[faixa] = None
    assert pontuar(faixas, exato, exato) == (None, 0)


def test_todo_palpite_recebe_a_maior_faixa_possivel():
    """RN01, conferida em todos os placares até 4 x 4."""
    placares = [Placar(a, b) for a in range(5) for b in range(5)]
    for palpite in placares:
        for placar in placares:
            _, pontos = pontuar(FAIXAS, palpite, placar)
            sozinhas = [pontuar({f: p}, palpite, placar)[1] for f, p in FAIXAS.items()]
            assert pontos == max(sozinhas)
            assert (pontos >= 5) == acertou_resultado(palpite, placar)


# Rotas

URL = "/api/regras"


@pytest.fixture
def publicados(monkeypatch) -> list[dict]:
    lista = []
    monkeypatch.setattr(eventos, "publicar", lista.append)
    return lista


def test_regras_de_fabrica_e_mudanca(cliente, admin, criar_conta, entrar, publicados):
    criar_conta()
    regras = cliente.get(URL, headers=entrar()).json()
    assert {n: regras[n] for n in PADRAO} == PADRAO
    assert (regras["travado"], regras["atualizado_em"]) == (False, None)

    novas = PADRAO | {"placar_exato": 10, "inscricao_centavos": 15000}
    for _ in range(2):  # salvar igual não gera outro registro
        r = cliente.put(URL, json=novas, headers=admin)
        assert (r.status_code, r.json()["inscricao_centavos"]) == (200, 15000)
    assert {n: cliente.get(URL, headers=admin).json()[n] for n in novas} == novas
    assert publicados == [{"tipo": "regras_atualizadas"}]

    [registro] = cliente.get("/api/auditoria", headers=admin).json()["itens"]
    assert registro["acao"] == "regras_alteradas"
    assert registro["antes"] == {"placar_exato": 15, "inscricao_centavos": None}
    assert registro["depois"] == {"placar_exato": 10, "inscricao_centavos": 15000}


@pytest.mark.parametrize(
    ("mudanca", "trecho"),
    [
        ({"premio_primeiro": 70}, "somam 110%"),
        ({"resultado": 20}, "Vencedor ou empate” não pode valer mais"),
        # Faixas que já existiram e foram retiradas.
        ({"vencedor_e_saldo": 10}, None),
        ({"vencedor_e_gols": 8}, None),
        ({"gols_de_um_time": 2}, None),
        ({"placar_exato": None, "resultado": None}, "pelo menos uma faixa"),
        ({"placar_exato": 0}, None),
        ({"placar_exato": 101}, None),
        ({"placar_exato": 7.5}, None),
        ({"bonus_campeao": 0}, None),
        ({"inscricao_centavos": -1}, None),
        ({"taxa": 101}, None),
        ({"outra": 1}, None),
    ],
)
def test_regras_invalidas_nao_sao_gravadas(cliente, admin, mudanca, trecho):
    r = cliente.put(URL, json=PADRAO | mudanca, headers=admin)
    assert r.status_code == 422
    if trecho:
        assert trecho in r.json()["detail"]
    assert cliente.get(URL, headers=admin).json()["atualizado_em"] is None


def test_valores_iguais_e_bonus_desligado_sao_aceitos(cliente, admin):
    novas = PADRAO | {"resultado": 15, "bonus_campeao": None}
    assert cliente.put(URL, json=novas, headers=admin).status_code == 200


def test_regras_travam_no_primeiro_jogo(cliente, sessao, admin):
    agora = agora_utc()
    jogos_service.aplicar_jogos(sessao, [jogo_externo(inicio=agora)], agora)
    sessao.commit()
    r = cliente.put(URL, json=PADRAO | {"taxa": 5}, headers=admin)
    assert r.status_code == 409
    regras = cliente.get(URL, headers=admin).json()
    assert (regras["travado"], regras["taxa"]) == (True, 0)


def test_inscricao_esquecida_e_definida_uma_vez_depois_do_inicio(
    cliente, sessao, admin
):
    agora = agora_utc()
    jogos_service.aplicar_jogos(sessao, [jogo_externo(inicio=agora)], agora)
    sessao.commit()

    def salvar(**mudancas):
        return cliente.put(URL, json=PADRAO | mudancas, headers=admin).status_code

    # Não serve de carona para mudar outra regra.
    assert salvar(inscricao_centavos=15000, taxa=5) == 409
    assert cliente.get(URL, headers=admin).json()["inscricao_centavos"] is None
    assert salvar(inscricao_centavos=0) == 422

    assert salvar(inscricao_centavos=15000) == 200
    [registro] = cliente.get("/api/auditoria", headers=admin).json()["itens"]
    assert registro["depois"] == {"inscricao_centavos": 15000}

    # Definida, trava como as outras.
    assert salvar(inscricao_centavos=20000) == 409
    assert salvar(inscricao_centavos=None) == 409
    regras = cliente.get(URL, headers=admin).json()
    assert (regras["travado"], regras["inscricao_centavos"]) == (True, 15000)


def test_simulacao_nao_grava(cliente, admin):
    faixas = {f.value: p for f, p in FAIXAS.items()}
    exemplos = cliente.post(f"{URL}/simular", json=faixas, headers=admin).json()
    assert [e["pontos"] for e in exemplos] == [15, 5, 0, 5]
    assert exemplos[2]["faixa"] is None
    fora_de_ordem = faixas | {"resultado": 16}
    r = cliente.post(f"{URL}/simular", json=fora_de_ordem, headers=admin)
    assert r.status_code == 422
    assert cliente.get(URL, headers=admin).json()["atualizado_em"] is None


def test_administrador_que_nao_participa(cliente, sessao, admin, criar_conta, entrar):
    criar_conta()
    agora = agora_utc()
    ao_vivo = jogo_externo(1, inicio=agora)
    jogos_service.aplicar_jogos(sessao, [ao_vivo, jogo_externo(2, inicio=None)], agora)
    jogos_service.repository.listar_jogos(sessao)[0].comecou_em = agora
    sessao.commit()
    eu = cliente.get("/api/auth/eu", headers=admin).json()
    assert eu["participa"] is True

    url = f"/api/participantes/{eu['id']}"
    r = cliente.patch(url, json={"participa": False}, headers=admin)
    assert (r.status_code, r.json()["participa"]) == (200, False)
    visto = cliente.get("/api/jogos/1/palpites", headers=admin).json()
    assert [p["nome"] for p in visto["sem_palpite"]] == ["Ana"]
    assert cliente.get("/api/palpites/pendentes", headers=admin).json()["total"] == 0
    palpite = {"palpites": [{"jogo_id": 2, "gols_mandante": 1, "gols_visitante": 0}]}
    assert cliente.put("/api/palpites", json=palpite, headers=admin).status_code == 403
    campeao = {"clube_id": 1}
    r = cliente.put("/api/palpites/campeao", json=campeao, headers=admin)
    assert r.status_code == 403
    assert cliente.put("/api/palpites", json=palpite, headers=entrar()).is_success
