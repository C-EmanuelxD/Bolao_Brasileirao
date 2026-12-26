from datetime import UTC, datetime, timedelta

import pytest

from app.modules.jogos import repository, service
from app.modules.jogos.models import Jogo
from app.modules.jogos.schemas import EstadoExibido
from app.services.resultados.base import EstadoJogo, LinhaClassificacao, Zona
from tests.conftest import AGORA, jogo_externo

INICIO = jogo_externo().inicio
NOVA_DATA = datetime(2027, 3, 10, 23, 0, tzinfo=UTC)


def aplicar(sessao, *externos):
    mudancas = service.aplicar_jogos(sessao, list(externos), AGORA)
    sessao.commit()
    return mudancas


def unico(sessao) -> Jogo:
    [jogo] = repository.listar_jogos(sessao)
    return jogo


def test_repetir_nao_duplica_nem_marca_mudanca(sessao):
    assert aplicar(sessao, jogo_externo()).criados == 1
    mudancas = aplicar(sessao, jogo_externo())
    assert (mudancas.criados, mudancas.alterados) == (0, [])
    assert len(repository.listar_clubes(sessao)) == 2
    assert unico(sessao).historico == []


def test_adiado_fica_sem_data_ate_haver_nova_e_mantem_a_rodada(sessao):
    aplicar(sessao, jogo_externo())
    adiado = jogo_externo(estado=EstadoJogo.ADIADO, rodada=9)
    aplicar(sessao, adiado)
    aplicar(sessao, adiado)  # a API segue repetindo a data antiga
    jogo = unico(sessao)
    assert (jogo.estado, jogo.inicio, jogo.rodada) == (EstadoJogo.ADIADO, None, 1)
    assert repository.listar_adiados(sessao) == [jogo]

    aplicar(sessao, jogo_externo(inicio=NOVA_DATA))
    sessao.expire_all()
    jogo = unico(sessao)
    assert (jogo.estado, jogo.inicio, jogo.foi_adiado) == (
        EstadoJogo.AGENDADO,
        NOVA_DATA,
        True,
    )
    assert [(h.inicio_anterior, h.inicio_novo) for h in jogo.historico] == [
        (INICIO, None),
        (None, NOVA_DATA),
    ]


def test_cancelamento_espera_o_administrador(sessao):
    aplicar(sessao, jogo_externo())
    aplicar(sessao, jogo_externo(estado=EstadoJogo.CANCELADO))
    jogo = unico(sessao)
    assert (jogo.estado, jogo.cancelamento_pendente) == (EstadoJogo.AGENDADO, True)


def test_cancelamento_confirmado_nao_e_desfeito(sessao):
    aplicar(sessao, jogo_externo())
    jogo = unico(sessao)
    jogo.estado, jogo.corrigido_em = EstadoJogo.CANCELADO, AGORA
    sessao.commit()
    aplicar(
        sessao,
        jogo_externo(estado=EstadoJogo.AO_VIVO, gols_mandante=1, gols_visitante=0),
    )
    assert unico(sessao).estado is EstadoJogo.CANCELADO


def test_interrompido_mantem_o_ultimo_placar(sessao):
    aplicar(
        sessao,
        jogo_externo(estado=EstadoJogo.AO_VIVO, gols_mandante=2, gols_visitante=1),
    )
    aplicar(sessao, jogo_externo(estado=EstadoJogo.INTERROMPIDO))
    jogo = unico(sessao)
    assert (jogo.gols_mandante, jogo.gols_visitante) == (2, 1)


def test_resposta_atrasada_nao_volta_o_placar(sessao):
    ao_vivo = {"estado": EstadoJogo.AO_VIVO, "gols_visitante": 0}
    novo = jogo_externo(gols_mandante=1, atualizado_em=AGORA, **ao_vivo)
    velho = jogo_externo(
        gols_mandante=0, atualizado_em=AGORA - timedelta(minutes=5), **ao_vivo
    )
    aplicar(sessao, velho)
    assert aplicar(sessao, novo).alterados == [1]
    mudancas = aplicar(sessao, velho)
    assert (mudancas.alterados, mudancas.ignorados) == ([], 1)
    assert unico(sessao).gols_mandante == 1


def test_dado_mais_novo_sem_mudanca_nao_conta_como_alteracao(sessao):
    aplicar(sessao, jogo_externo(atualizado_em=AGORA))
    depois = jogo_externo(atualizado_em=AGORA + timedelta(minutes=1))
    assert aplicar(sessao, depois).alterados == []
    assert unico(sessao).fonte_atualizada_em == depois.atualizado_em


def test_gol_que_chega_junto_com_o_intervalo_e_gravado(sessao):
    ao_vivo = {"estado": EstadoJogo.AO_VIVO, "gols_mandante": 0, "gols_visitante": 0}
    no_intervalo = {**ao_vivo, "estado": EstadoJogo.INTERVALO, "gols_visitante": 1}
    aplicar(sessao, jogo_externo(1, **ao_vivo), jogo_externo(2, **ao_vivo))
    assert aplicar(sessao, jogo_externo(1, **no_intervalo)).alterados == [1]
    jogo = repository.buscar_jogo(sessao, 1)
    assert (jogo.estado, jogo.gols_visitante) == (EstadoJogo.INTERVALO, 1)
    assert not service.palpite_aberto(jogo, AGORA)

    # O filtro "ao vivo" traz os dois; o filtro "intervalo", só quem parou.
    def filtrar(estado):
        return [j.id for j in service.listar_jogos(sessao, AGORA, None, estado)]

    assert sorted(filtrar(EstadoExibido.AO_VIVO)) == [1, 2]
    assert filtrar(EstadoExibido.INTERVALO) == [1]

    aplicar(sessao, jogo_externo(1, **ao_vivo | {"gols_visitante": 1}))
    assert repository.buscar_jogo(sessao, 1).estado is EstadoJogo.AO_VIVO


def test_status_desconhecido_mantem_tudo(sessao):
    aplicar(
        sessao,
        jogo_externo(estado=EstadoJogo.AO_VIVO, gols_mandante=2, gols_visitante=1),
    )
    assert aplicar(sessao, jogo_externo(estado=None, inicio=None)).alterados == []
    assert unico(sessao).estado is EstadoJogo.AO_VIVO


@pytest.mark.parametrize(
    ("agora", "esperado"),
    [
        (INICIO - timedelta(seconds=1), EstadoExibido.AGENDADO),
        (INICIO, EstadoExibido.ATRASADO),
    ],
)
def test_atrasado_e_calculado_na_leitura(sessao, agora, esperado):
    aplicar(sessao, jogo_externo())
    assert service.estado_exibido(unico(sessao), agora) is esperado


def test_jogo_adiado_nao_prende_a_rodada_atual(sessao):
    encerrado = {
        "estado": EstadoJogo.ENCERRADO,
        "gols_mandante": 1,
        "gols_visitante": 1,
    }
    aplicar(
        sessao,
        jogo_externo(1, **encerrado),
        jogo_externo(2, estado=EstadoJogo.ADIADO),
        jogo_externo(3, rodada=2, inicio=INICIO + timedelta(days=7)),
    )
    assert service.rodada_atual(sessao, AGORA).rodada == 2


def linha(numero: int, jogos: int, pontos: int = 0, zona=Zona.NENHUMA):
    return LinhaClassificacao(
        f"clube-{numero}", numero, pontos, jogos, 0, 0, 0, 0, 0, zona
    )


@pytest.mark.parametrize(
    ("novas", "aceita"),
    [
        ([linha(2, 0), linha(3, 0)], False),  # temporada seguinte, zerada
        ([linha(2, 38), linha(3, 37)], False),  # resposta velha
        ([linha(2, 39)], False),  # lista incompleta
        ([linha(2, 38), linha(3, 38)], True),  # correção de pontos
    ],
)
def test_tabela_com_menos_jogos_nao_substitui_a_gravada(sessao, novas, aceita):
    aplicar(sessao, jogo_externo())
    final = [linha(2, 38, 80), linha(3, 38, 70)]
    service.aplicar_classificacao(sessao, final, AGORA)
    service.aplicar_classificacao(sessao, novas, AGORA)
    sessao.commit()
    pontos = [c.pontos for c in service.classificacao(sessao)]
    assert pontos == ([0, 0] if aceita else [80, 70])


def test_zona_so_aparece_depois_do_primeiro_jogo(sessao):
    aplicar(sessao, jogo_externo())
    for jogos, esperada in ((0, None), (1, Zona.LIBERTADORES)):
        tabela = [linha(2, jogos, zona=Zona.LIBERTADORES)]
        service.aplicar_classificacao(sessao, tabela, AGORA)
        sessao.commit()
        sessao.expire_all()
        assert service.classificacao(sessao)[0].zona is esperada
