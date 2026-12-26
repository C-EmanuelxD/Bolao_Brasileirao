import threading
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.core.erros import ErroApi
from app.modules.auth.models import Perfil, Usuario
from app.modules.jogos import repository, service
from app.modules.jogos.models import Jogo
from app.modules.jogos.schemas import CorrecaoEntrada
from app.modules.sincronizacao.eventos import eventos
from app.services.resultados.base import EstadoJogo
from tests.conftest import jogo_externo

INICIO = jogo_externo().inicio
HORA = timedelta(hours=1)
OUTRO_DIA = datetime(2027, 3, 10, 23, 0, tzinfo=UTC)
AO_VIVO = {"estado": EstadoJogo.AO_VIVO, "gols_mandante": 1, "gols_visitante": 0}
FINAL = AO_VIVO | {"estado": EstadoJogo.ENCERRADO}


@pytest.fixture
def dono(sessao, criar_conta) -> Usuario:
    return sessao.get(Usuario, criar_conta("dono@example.com", Perfil.ADMIN, "Dono"))


def aplicar(sessao, agora, **mudancas):
    r = service.aplicar_jogos(sessao, [jogo_externo(**mudancas)], agora)
    sessao.commit()
    return r


def corrigir(sessao, dono, agora, estado, casa=None, fora=None, inicio=None):
    dados = CorrecaoEntrada(
        estado=estado,
        gols_mandante=casa,
        gols_visitante=fora,
        inicio=inicio,
        motivo="conferido na súmula",
    )
    return service.corrigir(sessao, 1, dados, dono, agora)


def situacao(sessao) -> tuple:
    sessao.expire_all()
    jogo = sessao.get(Jogo, 1)
    return jogo.estado.value, jogo.gols_mandante, jogo.gols_visitante


def pendencias(sessao, agora=INICIO) -> list[str]:
    return [p.motivo.value for p in service.pendencias(sessao, agora)]


def test_placar_corrigido_nao_e_sobrescrito_e_avisa_divergencia(sessao, dono):
    aplicar(sessao, INICIO, **FINAL)
    detalhe = corrigir(sessao, dono, INICIO + HORA, "encerrado", 1, 1)
    assert (detalhe.gols_visitante, detalhe.corrigido) == (1, True)
    assert pendencias(sessao) == ["divergencia"]

    aplicar(sessao, INICIO + 2 * HORA, **FINAL)
    assert situacao(sessao) == ("encerrado", 1, 1)
    [p] = service.pendencias(sessao, INICIO)
    assert (p.fonte.gols_mandante, p.fonte.gols_visitante) == (1, 0)

    # A API acertou depois: a divergência some, e a correção continua.
    aplicar(sessao, INICIO + 3 * HORA, **(FINAL | {"gols_visitante": 1}))
    assert pendencias(sessao) == []
    assert repository.listar_jogos(sessao)[0].corrigido_em is not None


def test_intervalo_nao_diverge_de_um_placar_corrigido_ao_vivo(sessao, dono):
    aplicar(sessao, INICIO, **AO_VIVO)
    corrigir(sessao, dono, INICIO, "ao_vivo", 2, 0)
    intervalo = AO_VIVO | {"estado": EstadoJogo.INTERVALO, "gols_mandante": 2}
    aplicar(sessao, INICIO + HORA, **intervalo)
    assert pendencias(sessao) == []
    aplicar(sessao, INICIO + HORA, **(intervalo | {"gols_mandante": 1}))
    assert pendencias(sessao) == ["divergencia"]


def test_confirmar_cancelamento(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    aplicar(sessao, INICIO - HORA, estado=EstadoJogo.CANCELADO)
    assert pendencias(sessao) == ["cancelamento_a_confirmar"]
    corrigir(sessao, dono, INICIO - HORA, "cancelado")
    assert pendencias(sessao) == []
    aplicar(sessao, INICIO, **AO_VIVO)
    assert situacao(sessao) == ("cancelado", None, None)
    assert pendencias(sessao) == ["divergencia"]


def test_recusar_cancelamento(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    aplicar(sessao, INICIO - HORA, estado=EstadoJogo.CANCELADO)
    corrigir(sessao, dono, INICIO - HORA, "agendado")
    aplicar(sessao, INICIO - HORA, estado=EstadoJogo.CANCELADO)  # a API insiste
    assert situacao(sessao)[0] == "agendado"
    assert pendencias(sessao) == ["divergencia"]
    aplicar(sessao, INICIO, **AO_VIVO)  # a API mudou de ideia
    assert situacao(sessao) == ("ao_vivo", 1, 0)
    assert pendencias(sessao) == []


def test_adiamento_manual_reabre_e_vale_ate_a_api_trazer_novidade(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    depois = INICIO + HORA
    detalhe = corrigir(sessao, dono, depois, "adiado")
    assert (detalhe.inicio, detalhe.palpite_aberto, detalhe.foi_adiado) == (
        None,
        True,
        True,
    )
    aplicar(sessao, depois)  # a API ainda não soube do adiamento
    assert situacao(sessao)[0] == "adiado"

    aplicar(sessao, depois, inicio=OUTRO_DIA)
    jogo = sessao.get(Jogo, 1)
    assert (jogo.estado, jogo.inicio, jogo.prazo_palpite) == (
        EstadoJogo.AGENDADO,
        OUTRO_DIA,
        OUTRO_DIA,
    )
    assert jogo.corrigido_em is None


def test_jogo_adiado_a_mao_fecha_se_a_api_disser_que_comecou(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    corrigir(sessao, dono, INICIO - HORA, "adiado")
    aplicar(sessao, INICIO, **AO_VIVO)
    jogo = sessao.get(Jogo, 1)
    assert situacao(sessao) == ("ao_vivo", 1, 0)
    assert not service.palpite_aberto(jogo, INICIO)


def test_adiar_por_engano_e_voltar_a_mesma_data(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    corrigir(sessao, dono, INICIO - HORA, "adiado")
    detalhe = corrigir(sessao, dono, INICIO - HORA, "agendado", inicio=INICIO)
    assert (detalhe.inicio, detalhe.foi_adiado) == (INICIO, False)
    assert detalhe.prazo_palpite == INICIO
    assert len(detalhe.historico) == 2


def test_inicio_falso_da_api_pode_ser_negado_mas_nao_reabre(sessao, dono):
    aplicar(sessao, INICIO - HORA, **AO_VIVO)
    detalhe = corrigir(sessao, dono, INICIO - HORA, "agendado")
    assert (detalhe.gols_mandante, detalhe.palpite_aberto) == (None, False)
    # A API segue contando a mesma história errada.
    aplicar(sessao, INICIO, **(AO_VIVO | {"gols_mandante": 3}))
    aplicar(sessao, INICIO, **FINAL)
    assert situacao(sessao) == ("agendado", None, None)
    assert pendencias(sessao) == ["divergencia"]


def test_nao_revela_palpites_antes_do_horario(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    with pytest.raises(ErroApi, match="ainda não chegou ao horário"):
        corrigir(sessao, dono, INICIO - HORA, "encerrado", 1, 0)
    assert sessao.get(Jogo, 1).comecou_em is None
    assert corrigir(sessao, dono, INICIO, "ao_vivo", 0, 0).palpite_aberto is False
    assert sessao.get(Jogo, 1).comecou_em == INICIO


def test_correcao_sem_mudanca_e_recusada(sessao, dono):
    aplicar(sessao, INICIO, **FINAL)
    with pytest.raises(ErroApi, match="já está assim"):
        corrigir(sessao, dono, INICIO, "encerrado", 1, 0)
    sessao.rollback()
    assert sessao.get(Jogo, 1).corrigido_em is None


@pytest.mark.parametrize(
    "dados",
    [
        {"estado": "encerrado", "gols_mandante": 1},
        {"estado": "encerrado", "gols_mandante": 1, "gols_visitante": -1},
        {"estado": "adiado", "gols_mandante": 1, "gols_visitante": 0},
        {"estado": "cancelado", "inicio": "2027-03-10T20:00:00-03:00"},
        {"estado": "adiado", "inicio": "2027-03-10T20:00:00"},  # sem fuso
        {"estado": "atrasado"},
        {"estado": "cancelado", "motivo": "   "},
    ],
)
def test_dados_invalidos(dados):
    with pytest.raises(ValidationError):
        CorrecaoEntrada(**({"motivo": "um motivo"} | dados))


def test_sincronizacao_espera_a_correcao_em_andamento(fabrica, sessao, dono):
    """Uma correção e uma sincronização no mesmo instante: vale a correção."""
    aplicar(sessao, INICIO, **AO_VIVO)
    with fabrica() as do_admin, fabrica() as da_api:
        jogo = repository.travar_jogo(do_admin, 1)
        jogo.gols_mandante, jogo.corrigido_em = 5, INICIO
        do_admin.flush()
        novo = AO_VIVO | {"gols_mandante": 2}
        sincronia = threading.Thread(target=aplicar, args=(da_api, INICIO), kwargs=novo)
        sincronia.start()
        sincronia.join(0.5)
        assert sincronia.is_alive()
        do_admin.commit()
        sincronia.join(10)
        assert not sincronia.is_alive()
    assert situacao(sessao) == ("ao_vivo", 5, 0)


def test_rotas_de_correcao(cliente, sessao, fonte, admin, monkeypatch):
    publicados = []
    monkeypatch.setattr(eventos, "publicar", publicados.append)
    passado = datetime.now(UTC) - 2 * HORA
    fonte.jogos = [jogo_externo(inicio=passado, **FINAL)]
    aplicar(sessao, passado, inicio=passado, **FINAL)
    url = "/api/jogos/1/correcao"
    corpo = {
        "estado": "encerrado",
        "gols_mandante": 2,
        "gols_visitante": 2,
        "motivo": "gol nos acréscimos",
    }
    assert cliente.put(url, json=corpo, headers=admin).json()["corrigido"] is True
    assert publicados == [{"tipo": "jogos_atualizados", "jogos": [1]}]
    [p] = cliente.get("/api/jogos/pendencias", headers=admin).json()
    assert (p["motivo"], p["fonte"]["gols_mandante"]) == ("divergencia", 1)

    motivo = {"motivo": "a súmula confirmou a API"}
    r = cliente.post(f"{url}/desfazer", json=motivo, headers=admin)
    assert r.json()["corrigido"] is False
    # A consulta forçada roda depois da resposta e traz de volta o placar da API.
    assert situacao(sessao) == ("encerrado", 1, 0)
    r = cliente.post(f"{url}/desfazer", json=motivo, headers=admin)
    assert r.status_code == 409
    r = cliente.put("/api/jogos/99/correcao", json=corpo, headers=admin)
    assert r.status_code == 404

    itens = cliente.get("/api/auditoria", headers=admin).json()["itens"]
    assert [i["acao"] for i in itens] == ["correcao_desfeita", "resultado_corrigido"]
    assert itens[1]["motivo"] == "gol nos acréscimos"
    assert (
        itens[1]["antes"]["gols_mandante"],
        itens[1]["depois"]["gols_mandante"],
    ) == (
        1,
        2,
    )


def test_desfazer_cancelamento(sessao, dono):
    aplicar(sessao, INICIO - HORA)
    corrigir(sessao, dono, INICIO - HORA, "cancelado")
    service.desfazer_correcao(sessao, 1, "engano", dono, INICIO - HORA)
    aplicar(sessao, INICIO - HORA)
    assert situacao(sessao)[0] == "agendado"
    assert service.palpite_aberto(sessao.get(Jogo, 1), INICIO - HORA)


def test_inicio_falso_corrigido_destrava_regras_e_campeao(sessao, dono):
    antes = INICIO - HORA
    aplicar(sessao, antes, **AO_VIVO)
    assert service.campeonato(sessao, antes).fechado
    corrigir(sessao, dono, antes, "agendado")
    campeonato = service.campeonato(sessao, antes)
    assert (campeonato.fechado, campeonato.em_andamento) == (False, False)
    # Só o jogo que teve os palpites revelados continua fechado.
    assert not service.palpite_aberto(sessao.get(Jogo, 1), antes)
    assert service.campeonato(sessao, INICIO).fechado
