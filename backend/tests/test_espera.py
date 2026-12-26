"""O agendador chama a cada 2 minutos e só deve consultar o banco quando há o que fazer."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.memoria import dados
from app.modules.auth.models import Usuario
from app.modules.homologacao import service as homologacao
from app.modules.homologacao.models import Resultado
from app.modules.jogos import service as jogos_service
from app.modules.jogos.schemas import CorrecaoEntrada
from app.modules.sincronizacao import service
from app.modules.sincronizacao.models import Origem, Tipo
from app.services.resultados.base import EstadoJogo, FonteIndisponivel
from tests.conftest import AGORA, esquecer_tudo, jogo_externo, limpar_banco

MINUTO, HORA, DIA = timedelta(minutes=1), timedelta(hours=1), timedelta(days=1)


@pytest.fixture
def rodar(fabrica, fonte):
    def _rodar(agora=AGORA, origem=Origem.AGENDADOR, forcar=False):
        registro = service.sincronizar(fabrica, fonte, origem, forcar, agora)
        return registro and (registro.tipo, registro.sucesso)

    return _rodar


def em(dia: int, hora: int, minuto: int = 0) -> datetime:
    return datetime(2027, 1, dia, hora, minuto, tzinfo=UTC)


def jogos_em(agora: datetime):
    """Um jogo em cada um de dois dias seguidos, com 2 horas de duração."""
    for numero, inicio in ((1, em(27, 21)), (2, em(28, 23, 31))):
        if agora < inicio:
            yield jogo_externo(numero, inicio=inicio)
        else:
            acabou = agora >= inicio + 2 * HORA
            estado = EstadoJogo.ENCERRADO if acabou else EstadoJogo.AO_VIVO
            yield jogo_externo(
                numero, inicio=inicio, estado=estado, gols_mandante=1, gols_visitante=0
            )


def simular(rodar, fonte, consultas, inicio: datetime, fim: datetime):
    """Chama a cada 2 minutos. Devolve o que foi feito e quantas chamadas consultaram."""
    feitas, acordou = [], 0
    agora = inicio
    while agora < fim:
        fonte.jogos = list(jogos_em(agora))
        fora = em(27, 3) <= agora < em(27, 3, 25)
        fonte.erro = FonteIndisponivel("fora do ar") if fora else None
        fonte.cota_restante = 40 if em(28, 21) <= agora < em(29, 0) else 900
        consultas.clear()
        if feito := rodar(agora):
            feitas.append((agora, *feito))
        acordou += bool(consultas)
        agora += 2 * MINUTO
    return feitas, acordou


@pytest.mark.parametrize(
    ("inicio", "fim", "tabelas", "falhas", "ao_vivo"),
    [
        # Véspera sem jogo, 6 horas, virada para dia de jogo (0h em Brasília) e falha.
        (em(26, 16), em(27, 6), 5, 3, 0),
        # A partida inteira, do dia de jogo ao encerramento.
        (em(27, 20), em(27, 23, 40), 4, 0, 58),
        # Cota baixa segura a tabela até a meia-noite em UTC, mas não os placares.
        (em(28, 21), em(29, 2), 3, 0, 59),
    ],
    ids=["dia_sem_jogo", "partida", "cota_baixa"],
)
def test_a_espera_nao_muda_nenhuma_sincronizacao(
    rodar, fonte, engine, consultas, monkeypatch, inicio, fim, tabelas, falhas, ao_vivo
):
    com_espera, acordou = simular(rodar, fonte, consultas, inicio, fim)
    limpar_banco(engine)
    esquecer_tudo()
    monkeypatch.setattr(service, "_planejar", lambda *_: None)
    sem_espera, sempre = simular(rodar, fonte, consultas, inicio, fim)

    assert com_espera == sem_espera
    # O cenário passou mesmo pelo que diz testar.
    feitas = [f[1:] for f in com_espera]
    assert (
        feitas.count((Tipo.TABELA, True)),
        feitas.count((Tipo.TABELA, False)),
        feitas.count((Tipo.AO_VIVO, True)),
    ) == (tabelas, falhas, ao_vivo)
    # Sem a espera, toda chamada consulta o banco. Com ela, só as que têm o que fazer.
    assert sempre == (fim - inicio) / (2 * MINUTO)
    assert acordou <= len(com_espera) + 2


def test_dia_sem_jogo_quase_nao_acorda_o_banco(rodar, fonte, consultas):
    fonte.jogos = [jogo_externo(inicio=AGORA + 5 * DIA)]
    acordou = 0
    for n in range(24 * 30):
        consultas.clear()
        rodar(AGORA + n * 2 * MINUTO)
        acordou += bool(consultas)
    assert acordou == 4


def test_webhook_e_forcar_nao_esperam(rodar, fonte):
    fonte.jogos = [jogo_externo(inicio=AGORA + 5 * DIA)]
    rodar()
    assert rodar(AGORA + MINUTO) is None
    assert rodar(AGORA + MINUTO, Origem.WEBHOOK) == (Tipo.AO_VIVO, True)
    assert rodar(AGORA + 2 * MINUTO, forcar=True) == (Tipo.TABELA, True)


def test_correcao_que_antecipa_um_jogo_cancela_a_espera(
    rodar, fonte, sessao, criar_conta
):
    fonte.jogos = [jogo_externo(inicio=AGORA + 5 * DIA)]
    rodar()
    agora = AGORA + 2 * MINUTO
    assert rodar(agora) is None
    dados_do_jogo = CorrecaoEntrada(
        estado=EstadoJogo.AGENDADO, inicio=agora + 2 * MINUTO, motivo="Antecipado"
    )
    admin = sessao.get(Usuario, criar_conta())
    jogos_service.corrigir(sessao, 1, dados_do_jogo, admin, agora)
    assert rodar(agora + 2 * MINUTO) == (Tipo.AO_VIVO, True)


def test_resultado_publicado_espera_e_reabrir_volta_a_buscar(
    rodar, sessao, criar_conta, consultas
):
    rodar()
    admin = sessao.get(Usuario, criar_conta())
    sessao.add(
        Resultado(id=1, campeao_id=1, homologado_por=admin.id, homologado_em=AGORA)
    )
    sessao.commit()
    assert rodar(AGORA + HORA) is None
    consultas.clear()
    assert rodar(AGORA + 2 * HORA) is None
    assert consultas == []

    homologacao.reabrir(sessao, "Placar errado", admin, AGORA + 2 * HORA)
    assert rodar(AGORA + 2 * HORA + 2 * MINUTO) == (Tipo.TABELA, True)


def test_falha_ao_planejar_nao_deixa_espera(rodar, fonte, monkeypatch):
    def quebrar(*_):
        raise RuntimeError("banco fora do ar")

    fonte.jogos = [jogo_externo(inicio=AGORA + 5 * DIA)]
    monkeypatch.setattr(service, "proxima_tarefa", quebrar)
    assert rodar() == (Tipo.TABELA, True)
    assert dados.ler(service.ESPERA, AGORA + MINUTO) is None
