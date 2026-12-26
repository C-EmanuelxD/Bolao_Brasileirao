from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.tempo import agora_utc
from app.modules.auth.models import Perfil, Usuario
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Jogo
from app.modules.palpites import service
from app.modules.palpites.models import Palpite
from app.modules.palpites.schemas import CampeaoEntrada, PalpiteEntrada
from app.services.resultados.base import EstadoJogo
from tests.conftest import jogo_externo

INICIO = jogo_externo().inicio  # 27/01/2027, 18h em Brasília
SEGUNDO = timedelta(seconds=1)
HORA = timedelta(hours=1)
OUTRO_DIA = datetime(2027, 3, 10, 23, 0, tzinfo=UTC)
AO_VIVO = {"estado": EstadoJogo.AO_VIVO, "gols_mandante": 0, "gols_visitante": 0}


@pytest.fixture
def ana(sessao, criar_conta) -> Usuario:
    return sessao.get(Usuario, criar_conta())


def aplicar(sessao, agora, *externos):
    jogos_service.aplicar_jogos(sessao, list(externos), agora)
    sessao.commit()


def aberto(sessao, agora) -> bool:
    [jogo] = jogos_repository.listar_jogos(sessao)
    return jogos_service.palpite_aberto(jogo, agora)


def palpitar(sessao, usuario, agora, gols=(2, 1), versao=0, jogo_id=1):
    entrada = PalpiteEntrada(
        jogo_id=jogo_id, gols_mandante=gols[0], gols_visitante=gols[1], versao=versao
    )
    [r] = service.salvar(sessao, usuario, [entrada], agora).resultados
    return r


def valendo(r) -> tuple[int, int] | None:
    return r.palpite and (r.palpite.gols_mandante, r.palpite.gols_visitante)


# Prazo de cada jogo


@pytest.mark.parametrize(
    ("agora", "esperado"),
    [
        (INICIO - SEGUNDO, "confirmado"),
        (INICIO, "recusado"),
        (INICIO + SEGUNDO, "recusado"),
    ],
)
def test_prazo_fecha_no_horario_do_jogo(sessao, ana, agora, esperado):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    assert palpitar(sessao, ana, agora).situacao == esperado


@pytest.mark.parametrize("novo", [INICIO - HORA, INICIO + HORA, OUTRO_DIA])
def test_mudanca_antes_do_prazo_vale_o_novo_horario(sessao, novo):
    antes = INICIO - 5 * HORA
    aplicar(sessao, antes, jogo_externo())
    aplicar(sessao, antes, jogo_externo(inicio=novo))
    assert aberto(sessao, novo - SEGUNDO)
    assert not aberto(sessao, novo)


@pytest.mark.parametrize("passou_por_adiado", [False, True])
def test_atraso_no_mesmo_dia_nao_reabre(sessao, passou_por_adiado):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    depois = INICIO + timedelta(minutes=10)
    if passou_por_adiado:
        aplicar(sessao, depois, jogo_externo(estado=EstadoJogo.ADIADO))
    atrasado = jogo_externo(inicio=INICIO + 2 * HORA)
    for _ in range(2):  # a sincronização repete o mesmo dado
        aplicar(sessao, depois, atrasado)
        assert not aberto(sessao, depois)


def test_adiado_reabre_e_mantem_o_palpite(sessao, ana):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    palpitar(sessao, ana, INICIO - HORA)
    depois = INICIO + HORA
    assert not aberto(sessao, depois)

    aplicar(sessao, depois, jogo_externo(estado=EstadoJogo.ADIADO))
    r = palpitar(sessao, ana, depois, gols=(0, 0), versao=1)
    assert (r.situacao, valendo(r)) == ("confirmado", (0, 0))

    aplicar(sessao, depois, jogo_externo(inicio=OUTRO_DIA))
    r = palpitar(sessao, ana, OUTRO_DIA, gols=(3, 3), versao=2)
    assert (r.situacao, valendo(r)) == ("recusado", (0, 0))


def test_remarcado_para_outro_dia_sem_passar_por_adiado_reabre(sessao):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    aplicar(sessao, INICIO + HORA, jogo_externo(inicio=OUTRO_DIA))
    assert aberto(sessao, OUTRO_DIA - SEGUNDO)


def test_jogo_que_comecou_nunca_reabre(sessao):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    aplicar(sessao, INICIO, jogo_externo(**AO_VIVO))
    interrompido = AO_VIVO | {"estado": EstadoJogo.INTERROMPIDO}
    aplicar(sessao, INICIO + HORA, jogo_externo(**interrompido))
    # Vai recomeçar do zero em outro dia: valem os mesmos palpites (RN16).
    aplicar(sessao, INICIO + 2 * HORA, jogo_externo(inicio=OUTRO_DIA))
    assert not aberto(sessao, INICIO + 3 * HORA)


def test_jogo_que_comeca_antes_da_hora_fecha_na_hora(sessao):
    antes = INICIO - timedelta(minutes=2)
    aplicar(sessao, INICIO - HORA, jogo_externo())
    aplicar(sessao, antes, jogo_externo(**AO_VIVO))
    assert not aberto(sessao, antes)


def test_cancelado_fica_fechado(sessao):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    sessao.scalars(select(Jogo)).one().estado = EstadoJogo.CANCELADO
    sessao.commit()
    assert not aberto(sessao, INICIO - HORA)


# Salvar


def test_cada_jogo_do_lote_e_decidido_sozinho(sessao, ana):
    antes, agora = INICIO - 2 * HORA, INICIO
    aplicar(
        sessao,
        antes,
        jogo_externo(1),
        *(jogo_externo(n, inicio=INICIO + HORA) for n in range(2, 6)),
    )
    palpitar(sessao, ana, antes, jogo_id=1)
    palpitar(sessao, ana, antes, jogo_id=2)
    entradas = [
        PalpiteEntrada(jogo_id=1, gols_mandante=0, gols_visitante=0, versao=1),
        PalpiteEntrada(jogo_id=2, gols_mandante=0, gols_visitante=0, versao=0),
        PalpiteEntrada(jogo_id=3, gols_mandante=1),
        PalpiteEntrada(jogo_id=4, gols_mandante=-1, gols_visitante=0),
        PalpiteEntrada(jogo_id=5, gols_mandante=99, gols_visitante=0),
        PalpiteEntrada(jogo_id=999, gols_mandante=1, gols_visitante=0),
    ]
    resultados = service.salvar(sessao, ana, entradas, agora).resultados
    assert [(r.situacao, valendo(r)) for r in resultados] == [
        ("recusado", (2, 1)),
        ("conflito", (2, 1)),
        ("invalido", None),
        ("invalido", None),
        ("confirmado", (99, 0)),
        ("invalido", None),
    ]
    sessao.expire_all()
    gravados = sessao.scalars(select(Palpite).order_by(Palpite.jogo_id)).all()
    assert [(p.jogo_id, p.gols_mandante) for p in gravados] == [(1, 2), (2, 2), (5, 99)]


def test_reenviar_nao_duplica_e_continua_confirmado_depois_do_prazo(sessao, ana):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    for agora in (INICIO - HORA, INICIO - SEGUNDO, INICIO + HORA):
        r = palpitar(sessao, ana, agora)
        assert (r.situacao, r.palpite.versao) == ("confirmado", 1)
        assert r.palpite.atualizado_em == INICIO - HORA


def test_conflito_se_resolve_enviando_a_versao_atual(sessao, ana):
    agora = INICIO - HORA
    aplicar(sessao, agora, jogo_externo())
    palpitar(sessao, ana, agora, gols=(1, 0))
    palpitar(sessao, ana, agora, gols=(2, 0), versao=1)
    r = palpitar(sessao, ana, agora, gols=(3, 0), versao=1)
    assert (r.situacao, valendo(r)) == ("conflito", (2, 0))
    r = palpitar(sessao, ana, agora, gols=(3, 0), versao=r.palpite.versao)
    assert (r.situacao, valendo(r), r.palpite.versao) == ("confirmado", (3, 0), 3)


def test_dois_aparelhos_ao_mesmo_tempo(fabrica, sessao, ana):
    agora = INICIO - HORA
    aplicar(sessao, agora, jogo_externo())

    def enviar(gols: int) -> str:
        with fabrica() as outra:
            return palpitar(outra, ana, agora, gols=(gols, 0)).situacao

    with ThreadPoolExecutor(6) as grupo:
        situacoes = sorted(grupo.map(enviar, range(6)))
    assert situacoes == ["confirmado"] + ["conflito"] * 5
    assert len(sessao.scalars(select(Palpite)).all()) == 1


# Leitura e rotas


@pytest.fixture
def jogos(sessao):
    """Jogo 1 fecha em uma hora, jogo 2 está sem data e jogo 3 fecha em um dia."""
    agora = agora_utc()
    aplicar(
        sessao,
        agora,
        jogo_externo(1, inicio=agora + HORA),
        jogo_externo(2, inicio=None),
        jogo_externo(3, inicio=agora + 24 * HORA),
    )


def corpo(jogo_id=1, casa=2, fora=1, versao=0):
    item = {"jogo_id": jogo_id, "gols_mandante": casa, "gols_visitante": fora}
    return {"palpites": [item | {"versao": versao}]}


def test_rodada_e_pendentes(cliente, criar_conta, entrar, jogos):
    criar_conta()
    cliente.headers.update(entrar())
    pendentes = cliente.get("/api/palpites/pendentes").json()
    assert [j["id"] for j in pendentes["jogos"]] == [1, 3, 2]
    r = cliente.put("/api/palpites", json=corpo())
    assert r.json()["resultados"][0]["situacao"] == "confirmado"

    rodada = cliente.get("/api/palpites").json()
    assert (rodada["rodada"], rodada["abertos_sem_palpite"]) == (1, 2)
    com_palpite = {i["jogo"]["id"]: i["palpite"] for i in rodada["jogos"]}
    assert com_palpite[1]["gols_mandante"] == 2
    assert com_palpite[2] is None
    assert all(i["jogo"]["palpite_aberto"] for i in rodada["jogos"])
    pendentes = cliente.get("/api/palpites/pendentes", params={"limite": 1}).json()
    assert (pendentes["total"], [j["id"] for j in pendentes["jogos"]]) == (2, [3])
    assert cliente.get("/api/palpites", params={"rodada": 2}).status_code == 404


def test_palpites_dos_outros_so_aparecem_com_o_jogo_em_andamento(
    cliente, sessao, admin, criar_conta, entrar, jogos
):
    criar_conta()
    ana = entrar()
    criar_conta("bia@example.com", nome="Bia")
    assert cliente.put("/api/palpites", json=corpo(), headers=ana).status_code == 200
    url = "/api/jogos/1/palpites"

    def oculto() -> bool:
        vistos = [
            cliente.get(url, headers=h) for h in (admin, entrar("bia@example.com"))
        ]
        assert all(v.json()["meu_palpite"] is None for v in vistos)
        return all(
            (v.json()["revelado"], v.json()["palpites"], v.json()["sem_palpite"])
            == (False, [], [])
            and "Ana" not in v.text
            for v in vistos
        )

    assert oculto()
    jogo = sessao.get(Jogo, 1)
    jogo.inicio = jogo.prazo_palpite = agora_utc() - HORA
    sessao.commit()
    assert oculto()  # atrasado: fechado, mas ainda não começou

    aplicar(sessao, agora_utc(), jogo_externo(1, inicio=jogo.inicio, **AO_VIVO))
    visto = cliente.get(url, headers=admin).json()
    assert visto["revelado"] is True
    assert [(p["pessoa"]["nome"], p["gols_mandante"]) for p in visto["palpites"]] == [
        ("Ana", 2)
    ]
    assert [p["nome"] for p in visto["sem_palpite"]] == ["Admin", "Bia"]
    assert "example.com" not in cliente.get(url, headers=admin).text


def test_quem_saiu_so_aparece_se_tinha_palpitado(
    cliente, sessao, admin, criar_conta, entrar, jogos
):
    criar_conta()
    cliente.put("/api/palpites", json=corpo(), headers=entrar())
    criar_conta("bia@example.com", nome="Bia")
    for usuario in sessao.scalars(
        select(Usuario).where(Usuario.perfil == Perfil.PARTICIPANTE)
    ):
        usuario.ativo = False
    sessao.commit()
    aplicar(sessao, agora_utc(), jogo_externo(1, **AO_VIVO))
    visto = cliente.get("/api/jogos/1/palpites", headers=admin).json()
    assert [p["pessoa"]["nome"] for p in visto["palpites"]] == ["Ana"]
    assert [p["nome"] for p in visto["sem_palpite"]] == ["Admin"]


@pytest.mark.parametrize(
    "dados",
    [
        {"palpites": []},
        {"palpites": corpo()["palpites"] * 2},
        corpo(jogo_id=2**31),
        corpo(casa="dois"),
    ],
)
def test_pedido_malformado(cliente, criar_conta, entrar, jogos, dados):
    criar_conta()
    r = cliente.put("/api/palpites", json=dados, headers=entrar())
    assert r.status_code == 422


def test_rotas_exigem_login(cliente):
    for rota in ("", "/pendentes", "/campeao", "/campeao/todos"):
        assert cliente.get(f"/api/palpites{rota}").status_code == 401
    assert cliente.get("/api/jogos/1/palpites").status_code == 401
    assert cliente.put("/api/palpites", json=corpo()).status_code == 401
    assert cliente.put("/api/palpites/campeao", json={"clube_id": 1}).status_code == 401


# Campeão


def escolher(sessao, usuario, agora, clube_id=1, versao=0):
    entrada = CampeaoEntrada(clube_id=clube_id, versao=versao)
    r = service.salvar_campeao(sessao, usuario, entrada, agora)
    return r.situacao, r.palpite and r.palpite.clube.id


def test_campeao_fecha_no_primeiro_jogo(sessao, ana):
    aplicar(sessao, INICIO - HORA, jogo_externo(1), jogo_externo(2, inicio=OUTRO_DIA))
    assert escolher(sessao, ana, INICIO - HORA) == ("confirmado", 1)
    assert escolher(sessao, ana, INICIO - HORA, 2, 1) == ("confirmado", 2)
    assert escolher(sessao, ana, INICIO - HORA, 3, 1) == ("conflito", 2)
    assert escolher(sessao, ana, INICIO - SEGUNDO, 99, 2) == ("invalido", 2)
    assert escolher(sessao, ana, INICIO, 3, 2) == ("recusado", 2)
    assert escolher(sessao, ana, INICIO, 2, 0) == ("confirmado", 2)  # reenvio
    meu = service.meu_campeao(sessao, ana, INICIO)
    assert (meu.aberto, meu.fecha_em) == (False, INICIO)


def test_campeao_continua_fechado_se_o_primeiro_jogo_atrasar(sessao, ana):
    aplicar(sessao, INICIO - HORA, jogo_externo())
    aplicar(sessao, INICIO + SEGUNDO, jogo_externo(inicio=INICIO + 2 * HORA))
    assert escolher(sessao, ana, INICIO + HORA) == ("recusado", None)
    # Fechado, mas oculto: nenhum jogo começou de fato.
    assert service.campeoes_de_todos(sessao, INICIO + HORA).revelado is False


def test_campeoes_aparecem_quando_o_campeonato_comeca(sessao, ana, criar_conta):
    criar_conta("bia@example.com", nome="Bia")
    aplicar(sessao, INICIO - HORA, jogo_externo())
    escolher(sessao, ana, INICIO - HORA)
    antes = service.campeoes_de_todos(sessao, INICIO - HORA)
    assert (antes.revelado, antes.palpites, antes.sem_palpite) == (False, [], [])

    aplicar(sessao, INICIO, jogo_externo(**AO_VIVO))
    todos = service.campeoes_de_todos(sessao, INICIO)
    assert [(p.pessoa.nome, p.clube.nome) for p in todos.palpites] == [
        ("Ana", "Clube 2")
    ]
    assert [p.nome for p in todos.sem_palpite] == ["Bia"]
