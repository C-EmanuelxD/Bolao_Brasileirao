import random
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.core.erros import ErroApi
from app.core.tempo import agora_utc
from app.modules.auth.models import Perfil, Usuario
from app.modules.bolao.models import Regras
from app.modules.bolao.pontuacao import Faixa
from app.modules.bolao.service import PADRAO
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Jogo
from app.modules.jogos.schemas import CorrecaoEntrada, PreviaEntrada
from app.modules.palpites.models import Palpite, PalpiteCampeao
from app.modules.ranking import service
from app.modules.ranking.calculo import Parcela, Soma, classificar
from app.modules.ranking.schemas import Visao
from app.services.resultados.base import EstadoJogo, LinhaClassificacao
from tests.conftest import AGORA, jogo_externo

E = EstadoJogo
PASSADO = datetime(2027, 1, 27, 21, 0, tzinfo=UTC)


@pytest.fixture
def pessoas(sessao):
    """Cria contas sem senha válida, para não pagar o custo do hash."""

    def _criar(*nomes: str, **campos) -> list[int]:
        contas = [
            Usuario(
                nome=nome,
                email=f"{nome.lower()}@example.com",
                senha_hash="x",
                criado_em=AGORA,
                **({"perfil": Perfil.PARTICIPANTE} | campos),
            )
            for nome in nomes
        ]
        sessao.add_all(contas)
        sessao.commit()
        return [c.id for c in contas]

    return _criar


@pytest.fixture
def jogar(sessao):
    """Recebe número, estado e placar, e grava como se viesse da API."""

    def _jogar(numero, estado=E.AGENDADO, casa=None, fora=None, rodada=1, **mudancas):
        externo = jogo_externo(
            numero,
            rodada=rodada,
            estado=estado,
            gols_mandante=casa,
            gols_visitante=fora,
            **mudancas,
        )
        jogos_service.aplicar_jogos(sessao, [externo], AGORA)
        sessao.commit()

    return _jogar


@pytest.fixture
def palpitar(sessao):
    def _palpitar(usuario_id, jogo_id, casa, fora):
        sessao.add(
            Palpite(
                usuario_id=usuario_id,
                jogo_id=jogo_id,
                gols_mandante=casa,
                gols_visitante=fora,
                versao=1,
                criado_em=AGORA,
                atualizado_em=AGORA,
            )
        )
        sessao.commit()

    return _palpitar


def geral(sessao, rodada=None, visao=Visao.AGORA):
    sessao.expire_all()
    return service.ranking(sessao, rodada, visao, AGORA)


def resumo(ranking) -> list[tuple]:
    return [
        (x.posicao, x.pessoa.nome, x.definitivos, x.provisorios) for x in ranking.linhas
    ]


# Exemplo do documento de requisitos


def test_exemplo_do_documento(sessao, pessoas, jogar, palpitar):
    """Rodada com 8 encerrados, 1 ao vivo e 1 adiado: A tem 45 e B tem 35 + 15."""
    a, b = pessoas("A", "B")
    for n in range(1, 9):
        jogar(n, E.ENCERRADO, 2, 1)
    jogar(9, E.AO_VIVO, 1, 0)
    jogar(10, E.ADIADO)
    for n in range(1, 4):  # 3 placares exatos: 45 pontos
        palpitar(a, n, 2, 1)
    palpitar(b, 1, 2, 1)
    for n in range(2, 6):  # 1 exato e 4 resultados certos: 35 pontos
        palpitar(b, n, 3, 0)
    palpitar(a, 9, 0, 0)
    palpitar(b, 9, 1, 0)

    agora = geral(sessao)
    assert resumo(agora) == [(1, "B", 35, 15), (2, "A", 45, 0)]
    assert [x.posicao_definitiva for x in agora.linhas] == [2, 1]
    assert (agora.provisorio, agora.andamento.parcial) == (True, True)
    assert agora.maximo_a_somar == 15
    assert agora.bonus_a_disputar == 50
    contagem = agora.andamento
    assert (contagem.concluidos, contagem.em_andamento, contagem.por_comecar) == (
        8,
        1,
        1,
    )
    definitivo = geral(sessao, visao=Visao.DEFINITIVO)
    assert resumo(definitivo) == [(1, "A", 45, 0), (2, "B", 35, 0)]
    assert definitivo.provisorio is False

    jogar(9, E.AO_VIVO, 1, 2)  # virou: B perde os 15 pontos
    assert resumo(geral(sessao)) == [(1, "A", 45, 0), (2, "B", 35, 0)]


# Desempate


def soma(pontos, exatos=0, certos=0) -> Soma:
    return Soma(Parcela(pontos, exatos, certos), Parcela())


@pytest.mark.parametrize(
    ("ana", "bia", "campeao", "posicoes"),
    [
        (soma(10), soma(15), (), {"Ana": 2, "Bia": 1}),
        (soma(30, 1, 3), soma(30, 2, 0), (), {"Ana": 2, "Bia": 1}),
        (soma(30, 1, 3), soma(30, 1, 4), (), {"Ana": 2, "Bia": 1}),
        (soma(30, 1, 3), soma(30, 1, 3), (2,), {"Ana": 2, "Bia": 1}),
        (soma(30, 1, 3), soma(30, 1, 3), (), {"Ana": 1, "Bia": 1}),
        # O ponto vem antes de tudo: exatos não compensam total menor.
        (soma(29, 9, 9), soma(30, 0, 0), (1,), {"Ana": 2, "Bia": 1}),
    ],
)
def test_criterios_de_desempate(ana, bia, campeao, posicoes):
    linhas = classificar(
        {1: "Ana", 2: "Bia"}, {1: ana, 2: bia}, acertaram_campeao=frozenset(campeao)
    )
    nomes = {1: "Ana", 2: "Bia"}
    assert {nomes[x.usuario_id]: x.posicao for x in linhas} == posicoes


def test_empate_repete_a_posicao_e_pula_a_seguinte():
    nomes = {1: "Zeca", 2: "Ana", 3: "Bia", 4: "Cida"}
    somas = {1: soma(20), 2: soma(20), 3: soma(5)}
    linhas = classificar(nomes, somas)
    assert [(x.posicao, nomes[x.usuario_id]) for x in linhas] == [
        (1, "Ana"),
        (1, "Zeca"),
        (3, "Bia"),
        (4, "Cida"),
    ]


# Estados do jogo


@pytest.mark.parametrize(
    ("estado", "casa", "fora", "definitivos", "provisorios"),
    [
        (E.ENCERRADO, 2, 1, 15, 0),
        (E.AO_VIVO, 2, 1, 0, 15),
        (E.INTERROMPIDO, 2, 1, 0, 15),
        (E.AO_VIVO, None, None, 0, 0),  # começou, e a API ainda não mandou o placar
        (E.AGENDADO, None, None, 0, 0),
        (E.ADIADO, None, None, 0, 0),
    ],
)
def test_pontos_por_estado(
    sessao, pessoas, jogar, palpitar, estado, casa, fora, definitivos, provisorios
):
    [ana] = pessoas("Ana")
    jogar(1, estado, casa, fora)
    palpitar(ana, 1, 2, 1)
    assert resumo(geral(sessao)) == [(1, "Ana", definitivos, provisorios)]


def test_jogo_que_recomeca_volta_a_disputar(sessao, pessoas, jogar, palpitar):
    [ana] = pessoas("Ana")
    jogar(1, E.INTERROMPIDO, 2, 1)
    palpitar(ana, 1, 2, 1)
    jogar(1, E.AGENDADO, inicio=PASSADO + timedelta(days=30))
    r = geral(sessao)
    assert (resumo(r), r.maximo_a_somar) == ([(1, "Ana", 0, 0)], 15)


def test_adiado_soma_na_rodada_original(sessao, pessoas, jogar, palpitar):
    [ana] = pessoas("Ana")
    jogar(1, E.ADIADO, rodada=3)
    jogar(2, E.ENCERRADO, 0, 0, rodada=4)
    palpitar(ana, 1, 2, 1)
    assert geral(sessao, rodada=3).andamento.parcial is True
    jogar(1, E.ENCERRADO, 2, 1, rodada=9)  # a API mudou o número da rodada
    terceira = geral(sessao, rodada=3)
    assert (resumo(terceira), terceira.andamento.parcial) == (
        [(1, "Ana", 15, 0)],
        False,
    )
    assert resumo(geral(sessao, rodada=4)) == [(1, "Ana", 0, 0)]
    with pytest.raises(ErroApi, match="Rodada não encontrada"):
        geral(sessao, rodada=9)


# Campeão


def test_bonus_so_entra_depois_do_ultimo_jogo(sessao, pessoas, jogar, palpitar):
    ana, bia = pessoas("Ana", "Bia")
    jogar(1, E.ENCERRADO, 1, 0)
    jogar(2, E.AO_VIVO, 1, 0)
    palpitar(ana, 1, 1, 0)
    lider = LinhaClassificacao("clube-2", 1, 3, 1, 1, 0, 0, 1, 0)
    jogos_service.aplicar_classificacao(sessao, [lider], AGORA)
    sessao.add_all(
        PalpiteCampeao(
            usuario_id=u, clube_id=c, versao=1, criado_em=AGORA, atualizado_em=AGORA
        )
        for u, c in ((ana, 2), (bia, 1))
    )
    sessao.commit()
    antes = geral(sessao)
    assert [x.bonus_campeao for x in antes.linhas] == [0, 0]
    assert antes.bonus_a_disputar == 50

    jogar(2, E.ENCERRADO, 1, 0)
    fim = geral(sessao)
    assert [(x.pessoa.nome, x.bonus_campeao, x.total) for x in fim.linhas] == [
        ("Bia", 50, 50),
        ("Ana", 0, 15),
    ]
    assert (fim.provisorio, fim.bonus_a_disputar) == (True, 0)
    # Só a homologação confirma o campeão.
    definitivo = geral(sessao, visao=Visao.DEFINITIVO)
    assert [x.total for x in definitivo.linhas] == [15, 0]


# Quem aparece


def test_quem_aparece_no_ranking(sessao, pessoas, jogar, palpitar):
    [ana] = pessoas("Ana")
    [saiu] = pessoas("Saiu", ativo=False)
    pessoas("Nunca", ativo=False)
    [fora] = pessoas("Fora", participa=False)
    jogar(1, E.ENCERRADO, 1, 0)
    for usuario in (ana, saiu, fora):
        palpitar(usuario, 1, 1, 0)
    assert [x.pessoa.nome for x in geral(sessao).linhas] == ["Ana", "Saiu"]


# Correção e prévia


def test_previa_mostra_o_que_a_correcao_faz_e_nao_grava(
    sessao, pessoas, jogar, palpitar
):
    ana, bia, dono = pessoas("Ana", "Bia", "Dono")
    jogar(1, E.ENCERRADO, 1, 0)
    palpitar(ana, 1, 1, 0)
    palpitar(bia, 1, 1, 1)
    antes = resumo(geral(sessao))
    dados = {"estado": "encerrado", "gols_mandante": 1, "gols_visitante": 1}

    previa = service.prever_correcao(sessao, 1, PreviaEntrada(**dados), AGORA)
    assert previa.mudam == 2
    assert [
        (x.pessoa.nome, x.posicao_atual, x.posicao, x.total_atual, x.total)
        for x in previa.linhas
    ] == [("Bia", 2, 1, 0, 15), ("Ana", 1, 2, 15, 0), ("Dono", 2, 2, 0, 0)]
    assert resumo(geral(sessao)) == antes
    assert sessao.get(Jogo, 1).corrigido_em is None

    jogos_service.corrigir(
        sessao,
        1,
        CorrecaoEntrada(**dados, motivo="conferido"),
        sessao.get(Usuario, dono),
        AGORA,
    )
    depois = [(x.posicao, x.pessoa.nome, x.total) for x in geral(sessao).linhas]
    assert depois == [(x.posicao, x.pessoa.nome, x.total) for x in previa.linhas]


def test_previa_de_jogo_que_ainda_nao_pontuava(sessao, pessoas, jogar, palpitar):
    [ana] = pessoas("Ana")
    jogar(1)  # agendado, com o horário já vencido
    palpitar(ana, 1, 2, 2)
    dados = PreviaEntrada(estado="ao_vivo", gols_mandante=2, gols_visitante=2)
    previa = service.prever_correcao(sessao, 1, dados, AGORA)
    assert [(x.total_atual, x.total) for x in previa.linhas] == [(0, 15)]
    sessao.expire_all()
    assert sessao.get(Jogo, 1).comecou_em is None  # nada foi revelado


@pytest.mark.parametrize(
    ("dados", "trecho"),
    [
        ({"estado": "agendado"}, "já está assim"),
        (
            {"estado": "encerrado", "gols_mandante": 1, "gols_visitante": 0},
            "ainda não chegou",
        ),
    ],
)
def test_previa_recusa_o_mesmo_que_a_correcao(sessao, jogar, dados, trecho):
    jogar(1, inicio=AGORA + timedelta(hours=1))
    with pytest.raises(ErroApi, match=trecho):
        service.prever_correcao(sessao, 1, PreviaEntrada(**dados), AGORA)
    assert sessao.get(Jogo, 1).comecou_em is None


# Conferência independente

SQL = """
WITH valendo AS (
    SELECT p.usuario_id, j.estado, p.gols_mandante a, p.gols_visitante b,
           j.gols_mandante x, j.gols_visitante y
    FROM palpites p JOIN jogos j ON j.id = p.jogo_id
    WHERE j.estado IN ('encerrado', 'ao_vivo', 'interrompido')
), pontos AS (
    SELECT usuario_id, estado = 'encerrado' AS definitivo,
        a = x AND b = y AS exato,
        sign(a - b) = sign(x - y) AS certo,
        CASE WHEN a = x AND b = y THEN 15
             WHEN sign(a - b) = sign(x - y) AND x <> y AND a - b = x - y THEN 10
             WHEN sign(a - b) = sign(x - y) AND x <> y AND (a = x OR b = y) THEN 8
             WHEN sign(a - b) = sign(x - y) THEN 5
             WHEN a = x OR b = y THEN 2
             ELSE 0 END AS pontos
    FROM valendo
), soma AS (
    SELECT u.nome,
        coalesce(sum(pontos) FILTER (WHERE definitivo), 0) AS definitivos,
        coalesce(sum(pontos) FILTER (WHERE NOT definitivo), 0) AS provisorios,
        count(*) FILTER (WHERE exato) AS exatos,
        count(*) FILTER (WHERE certo AND NOT exato) AS certos
    FROM usuarios u LEFT JOIN pontos ON pontos.usuario_id = u.id
    GROUP BY u.id, u.nome
)
SELECT rank() OVER (ORDER BY definitivos + provisorios DESC, exatos DESC, certos DESC),
       nome, definitivos, provisorios, exatos, certos
FROM soma ORDER BY 1, nome
"""


@pytest.mark.parametrize("semente", [1, 2, 3])
def test_bate_com_um_calculo_separado_em_sql(sessao, pessoas, semente):
    sorteio = random.Random(semente)
    todas = dict(zip((f.value for f in Faixa), (15, 10, 8, 5, 2), strict=True))
    sessao.add(Regras(**(PADRAO | todas), id=1, atualizado_em=AGORA))
    ids = pessoas(*(f"P{n:02}" for n in range(12)))
    estados = [E.ENCERRADO] * 5 + [E.AO_VIVO, E.INTERROMPIDO, E.AGENDADO, E.ADIADO]
    externos = []
    for n in range(1, 61):
        estado = sorteio.choice(estados)
        com_placar = estado in (E.ENCERRADO, E.AO_VIVO, E.INTERROMPIDO)
        gols = [sorteio.randint(0, 3) if com_placar else None for _ in range(2)]
        externos.append(
            jogo_externo(
                n,
                rodada=(n - 1) // 10 + 1,
                estado=estado,
                gols_mandante=gols[0],
                gols_visitante=gols[1],
            )
        )
    jogos_service.aplicar_jogos(sessao, externos, AGORA)
    sessao.add_all(
        Palpite(
            usuario_id=u,
            jogo_id=j,
            gols_mandante=sorteio.randint(0, 3),
            gols_visitante=sorteio.randint(0, 3),
            versao=1,
            criado_em=AGORA,
            atualizado_em=AGORA,
        )
        for u in ids
        for j in range(1, 61)
        if sorteio.random() < 0.8
    )
    sessao.commit()

    def linhas() -> list[tuple]:
        return [
            (x.posicao, x.pessoa.nome, x.definitivos, x.provisorios, x.exatos, x.certos)
            for x in geral(sessao).linhas
        ]

    esperado = [tuple(linha) for linha in sessao.execute(text(SQL))]
    assert linhas() == esperado
    assert linhas() == esperado  # recalcular não muda nada

    # A soma das rodadas de cada pessoa é o total dela no geral.
    for linha in geral(sessao).linhas:
        pessoa = service.pessoa(sessao, linha.pessoa.id, AGORA)
        assert pessoa.geral == linha
        for campo in ("definitivos", "provisorios", "exatos", "certos"):
            por_rodada = sum(getattr(r, campo) for r in pessoa.rodadas)
            assert por_rodada == getattr(linha, campo)


# Soma reaproveitada


def test_soma_reaproveitada_nunca_fica_velha(
    sessao, pessoas, jogar, palpitar, monkeypatch
):
    leituras = []
    original = service.repository.palpites
    monkeypatch.setattr(
        service.repository,
        "palpites",
        lambda *args: leituras.append(1) or original(*args),
    )
    ana, bia = pessoas("Ana", "Bia")
    jogar(1, E.AO_VIVO, 1, 0)
    palpitar(ana, 1, 1, 0)

    def pontos() -> dict[str, int]:
        return {x.pessoa.nome: x.total for x in geral(sessao).linhas}

    assert pontos() == pontos() == {"Ana": 15, "Bia": 0}
    assert len(leituras) == 1

    palpitar(bia, 1, 3, 0)  # palpite novo
    assert pontos() == {"Ana": 15, "Bia": 5}
    palpite = sessao.query(Palpite).filter_by(usuario_id=bia).one()
    palpite.gols_mandante, palpite.versao = 1, 2  # palpite alterado
    sessao.commit()
    assert pontos() == {"Ana": 15, "Bia": 15}
    jogar(1, E.AO_VIVO, 1, 1)  # gol
    assert pontos() == {"Ana": 0, "Bia": 0}
    jogar(1, E.AO_VIVO, 1, 0)  # gol anulado
    assert pontos() == {"Ana": 15, "Bia": 15}
    sessao.add(Regras(**(PADRAO | {"placar_exato": 20}), id=1, atualizado_em=AGORA))
    sessao.commit()  # regra nova
    assert pontos() == {"Ana": 20, "Bia": 20}
    sessao.get(Usuario, bia).participa = False
    sessao.commit()
    assert pontos() == {"Ana": 20}


# Rotas e sigilo


def test_pontos_por_jogo_e_sigilo(
    cliente, sessao, admin, criar_conta, entrar, palpitar
):
    ana, bia = criar_conta(), criar_conta("bia@example.com", nome="Bia")
    agora = agora_utc()
    antes, depois = agora - timedelta(hours=3), agora + timedelta(hours=3)
    externos = [
        jogo_externo(
            1, inicio=antes, estado=E.ENCERRADO, gols_mandante=2, gols_visitante=1
        ),
        jogo_externo(
            2, inicio=antes, estado=E.AO_VIVO, gols_mandante=0, gols_visitante=0
        ),
        jogo_externo(3, inicio=antes),  # atrasado
        jogo_externo(4, inicio=depois),
    ]
    jogos_service.aplicar_jogos(sessao, externos, agora)
    sessao.commit()
    for jogo, casa in ((1, 3), (3, 7), (4, 7)):
        palpitar(ana, jogo, casa, 0)
    url = f"/api/ranking/{ana}/rodadas/1"

    def ver(cabecalho):
        jogos = cliente.get(url, headers=cabecalho).json()["jogos"]
        return [
            (
                j["palpite"] and j["palpite"]["gols_mandante"],
                j["oculto"],
                j["situacao"],
                j["pontos"],
            )
            for j in sorted(jogos, key=lambda j: j["jogo"]["id"])
        ]

    visiveis = [(3, False, "definitivo", 5), (None, False, "provisorio", 0)]
    assert ver(entrar()) == [
        *visiveis,
        (7, False, "a_disputar", None),
        (7, False, "a_disputar", None),
    ]
    escondidos = [(None, True, "a_disputar", None)] * 2
    assert ver(entrar("bia@example.com")) == visiveis + escondidos
    assert ver(admin) == visiveis + escondidos

    # Os mesmos pontos nas telas de palpites e do jogo.
    itens = cliente.get("/api/palpites", headers=entrar()).json()["jogos"]
    por_jogo = {i["jogo"]["id"]: (i["situacao_pontos"], i["pontos"]) for i in itens}
    assert por_jogo[1] == ("definitivo", 5)
    assert por_jogo[4] == ("a_disputar", None)
    jogo = cliente.get("/api/jogos/1/palpites", headers=admin).json()
    assert jogo["situacao_pontos"] == "definitivo"
    assert [(p["faixa"], p["pontos"]) for p in jogo["palpites"]] == [("resultado", 5)]

    pessoa = cliente.get(f"/api/ranking/{ana}", headers=admin).json()
    assert (pessoa["geral"]["posicao"], pessoa["rodadas"][0]["total"]) == (1, 5)
    assert pessoa["rodadas"][0]["maximo_a_somar"] == 30
    assert cliente.get(f"/api/ranking/{bia}", headers=admin).is_success
    texto = cliente.get("/api/ranking", headers=admin).text
    assert "example.com" not in texto


def test_rotas_com_erro(cliente, admin):
    assert cliente.get("/api/ranking", headers=admin).json()["linhas"][0]["total"] == 0
    for caminho in ("/99", "/1/rodadas/5", "?rodada=5"):
        r = cliente.get(f"/api/ranking{caminho}", headers=admin)
        assert r.status_code == 404, caminho
    assert cliente.get("/api/ranking?rodada=39", headers=admin).status_code == 422
    previa = {"estado": "cancelado"}
    r = cliente.post("/api/jogos/99/correcao/previa", json=previa, headers=admin)
    assert r.status_code == 404
