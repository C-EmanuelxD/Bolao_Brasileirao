from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.modules.jogos import repository
from app.modules.sincronizacao import service
from app.modules.sincronizacao.eventos import eventos
from app.modules.sincronizacao.models import Origem, Tipo
from app.services.resultados.base import EstadoJogo, FonteIndisponivel
from tests.conftest import AGORA, jogo_externo

AMANHA = AGORA + timedelta(days=1)


@pytest.fixture
def rodar(fabrica, fonte):
    def _rodar(agora=AGORA, origem=Origem.AGENDADOR, forcar=False):
        registro = service.sincronizar(fabrica, fonte, origem, forcar, agora)
        return registro and (registro.tipo, registro.sucesso)

    return _rodar


@pytest.fixture
def publicados(monkeypatch):
    mensagens = []
    monkeypatch.setattr(eventos, "publicar", mensagens.append)
    return mensagens


def test_banco_vazio_importa_a_tabela(rodar, fonte, sessao):
    assert rodar() == (Tipo.TABELA, True)
    assert fonte.chamadas == ["tabela", "classificacao"]
    assert repository.listar_classificacao(sessao)[0].pontos == 3


def test_ao_vivo_a_cada_dois_minutos_e_tabela_a_cada_hora(rodar):
    rodar()
    assert rodar(AGORA + timedelta(minutes=1)) is None
    assert rodar(AGORA + timedelta(minutes=2)) == (Tipo.AO_VIVO, True)
    assert rodar(AGORA + timedelta(minutes=3)) is None
    assert rodar(AGORA + timedelta(hours=1)) == (Tipo.TABELA, True)


def test_sem_jogo_no_dia_a_tabela_espera_seis_horas(rodar, fonte):
    fonte.jogos = [jogo_externo(inicio=AGORA + timedelta(days=5))]
    rodar()
    assert rodar(AGORA + timedelta(hours=5)) is None
    assert rodar(AGORA + timedelta(hours=6)) == (Tipo.TABELA, True)


def test_jogo_encerrado_para_a_consulta_ao_vivo_e_atualiza_classificacao(rodar, fonte):
    rodar()
    fonte.jogos = [
        jogo_externo(estado=EstadoJogo.ENCERRADO, gols_mandante=1, gols_visitante=0)
    ]
    fonte.chamadas.clear()
    rodar(AGORA + timedelta(minutes=2))
    assert fonte.chamadas == ["ao_vivo", "classificacao"]
    assert rodar(AGORA + timedelta(minutes=4)) is None


def test_falha_mantem_dados_registra_erro_e_espera(rodar, fonte, sessao):
    rodar()
    fonte.erro = FonteIndisponivel("fora do ar")
    falha = AGORA + timedelta(hours=1)
    assert rodar(falha) == (Tipo.TABELA, False)
    assert len(repository.listar_jogos(sessao)) == 1
    assert service.ultima(sessao).erro == "fora do ar"

    fonte.erro = None
    # Os placares continuam enquanto a tabela aguarda.
    assert rodar(falha + timedelta(minutes=2)) == (Tipo.AO_VIVO, True)
    assert rodar(falha + timedelta(minutes=10)) == (Tipo.TABELA, True)


def test_erro_interno_nao_expoe_detalhes(rodar, fonte, sessao):
    fonte.erro = RuntimeError("senha=123")
    assert rodar() == (Tipo.TABELA, False)
    assert service.ultima(sessao).erro == "Erro interno: RuntimeError"


def test_falha_na_classificacao_nao_descarta_jogos(rodar, fonte, sessao):
    fonte.erro_classificacao = True
    assert rodar() == (Tipo.TABELA, True)
    assert len(repository.listar_jogos(sessao)) == 1


def test_cota_baixa_reserva_chamadas_para_o_ao_vivo(rodar, fonte):
    fonte.cota_restante = 49
    rodar()
    assert rodar(AGORA + timedelta(hours=1)) == (Tipo.AO_VIVO, True)
    # A cota renova à meia-noite em UTC, 2 horas depois de AGORA.
    assert rodar(AGORA + timedelta(hours=2, minutes=5)) == (Tipo.TABELA, True)


def test_trava_impede_execucao_simultanea(rodar, fabrica, fonte):
    with fabrica() as outra:
        outra.execute(select(func.pg_advisory_xact_lock(service.CHAVE_TRAVA)))
        assert rodar() is None
    assert fonte.chamadas == []


def test_webhook_e_forcar_ignoram_o_intervalo(rodar):
    rodar()
    assert rodar(origem=Origem.WEBHOOK) == (Tipo.AO_VIVO, True)
    assert rodar(forcar=True) == (Tipo.TABELA, True)


def test_so_avisa_as_telas_quando_algo_muda(rodar, fonte, publicados):
    rodar()
    rodar(AGORA + timedelta(minutes=2))
    assert len(publicados) == 1
    fonte.jogos = [
        jogo_externo(estado=EstadoJogo.AO_VIVO, gols_mandante=1, gols_visitante=0)
    ]
    rodar(AGORA + timedelta(minutes=4))
    assert publicados[1] == {"tipo": "jogos_atualizados", "jogos": [1]}
