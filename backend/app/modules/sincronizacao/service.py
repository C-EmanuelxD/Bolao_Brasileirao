"""Decide o que está na hora de sincronizar e executa.

Não há relógio aqui: um agendador externo chama a rota a cada 2 minutos.
"""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.tempo import agora_utc, limites_do_dia
from app.modules.homologacao import trava
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.sincronizacao.eventos import eventos
from app.modules.sincronizacao.models import Origem, Sincronizacao, Tipo
from app.services.resultados.base import FonteIndisponivel, FonteResultados

logger = logging.getLogger(__name__)

TABELA_EM_DIA_DE_JOGO = timedelta(hours=1)
TABELA_NORMAL = timedelta(hours=6)
# Um pouco menos que os 2 minutos do agendador, para um pequeno adiantamento não pular a vez.
AO_VIVO = timedelta(seconds=100)
# Cada tentativa da tabela gasta até 5 chamadas, então uma falha não é repetida de imediato.
ESPERA_APOS_FALHA = timedelta(minutes=10)
# Jogos parados há mais tempo que isso ficam por conta da sincronização da tabela.
JANELA_AO_VIVO = timedelta(hours=24)
COTA_RESERVADA = 50
CHAVE_TRAVA = 20270127


def sincronizar(
    fabrica: Callable[[], Session],
    fonte: FonteResultados,
    origem: Origem,
    forcar: bool = False,
    agora: datetime | None = None,
) -> Sincronizacao | None:
    """Executa o que estiver na hora. Devolve None se não havia nada a fazer."""
    agora = agora or agora_utc()
    with fabrica() as sessao:
        # A trava vale até o fim da transação, inclusive com pooler de conexões.
        if not travar(sessao):
            logger.info("Já existe uma sincronização em andamento")
            return None

        # Com o resultado publicado, nada muda. Isso também impede que os dados da
        # temporada seguinte entrem no lugar dos desta.
        if trava.homologado(sessao):
            return None

        tipo = escolher_tarefa(sessao, agora, origem, forcar)
        if tipo is None:
            return None

        registro = Sincronizacao(tipo=tipo, origem=origem, inicio=agora)
        alterados: list[int] = []
        criados = 0
        try:
            mudancas = _executar(sessao, fonte, tipo, agora)
            alterados, criados = mudancas.alterados, mudancas.criados
            registro.sucesso = True
            registro.jogos_criados = criados
            registro.jogos_alterados = len(alterados)
            _concluir(sessao, registro, fonte)
        except Exception as erro:
            sessao.rollback()
            logger.exception("Falha ao sincronizar (%s)", tipo)
            conhecida = isinstance(erro, FonteIndisponivel)
            registro = Sincronizacao(
                tipo=tipo, origem=origem, inicio=agora, sucesso=False
            )
            registro.erro = (
                str(erro)[:500] if conhecida else f"Erro interno: {type(erro).__name__}"
            )
            _concluir(sessao, registro, fonte)
            return registro

    if alterados or criados:
        eventos.publicar({"tipo": "jogos_atualizados", "jogos": alterados})
    return registro


def travar(sessao: Session) -> bool:
    """Impede uma busca até o fim da transação. False se já houver uma em andamento."""
    return bool(sessao.scalar(select(func.pg_try_advisory_xact_lock(CHAVE_TRAVA))))


def _concluir(sessao: Session, registro: Sincronizacao, fonte: FonteResultados) -> None:
    registro.fim = agora_utc()
    registro.cota_restante = fonte.cota_restante
    sessao.add(registro)
    sessao.commit()


def _executar(
    sessao: Session, fonte: FonteResultados, tipo: Tipo, agora: datetime
) -> jogos_service.Mudancas:
    if tipo is Tipo.TABELA:
        externos = fonte.jogos_da_temporada()
    else:
        hoje, um_dia = agora.astimezone(UTC).date(), timedelta(days=1)
        externos = fonte.jogos_entre(hoje - um_dia, hoje + um_dia)
    mudancas = jogos_service.aplicar_jogos(sessao, externos, agora)

    if tipo is Tipo.TABELA or mudancas.encerrados:
        try:
            linhas = fonte.classificacao()
        except FonteIndisponivel as erro:
            # A classificação é secundária: não descarta os placares já recebidos.
            logger.warning("Classificação não atualizada: %s", erro)
        else:
            jogos_service.aplicar_classificacao(sessao, linhas, agora)
    return mudancas


def escolher_tarefa(
    sessao: Session, agora: datetime, origem: Origem, forcar: bool = False
) -> Tipo | None:
    if forcar or not jogos_repository.existe_jogo(sessao):
        if forcar or not _falhou_ha_pouco(sessao, agora):
            return Tipo.TABELA
        return None
    if origem is Origem.WEBHOOK:
        return Tipo.AO_VIVO

    dia_de_jogo = jogos_repository.existe_jogo_entre(sessao, *limites_do_dia(agora))
    intervalo = TABELA_EM_DIA_DE_JOGO if dia_de_jogo else TABELA_NORMAL
    ultima_tabela = ultima(sessao, sucesso=True, tipo=Tipo.TABELA)
    if (
        _venceu(ultima_tabela, intervalo, agora)
        and not _falhou_ha_pouco(sessao, agora)
        and not _cota_baixa(sessao, agora)
    ):
        return Tipo.TABELA

    em_aberto = jogos_repository.existe_jogo_em_aberto(
        sessao, agora - JANELA_AO_VIVO, agora
    )
    if em_aberto and _venceu(ultima(sessao, sucesso=True), AO_VIVO, agora):
        return Tipo.AO_VIVO
    return None


def ultima(
    sessao: Session, sucesso: bool | None = None, tipo: Tipo | None = None
) -> Sincronizacao | None:
    consulta = select(Sincronizacao).order_by(
        Sincronizacao.inicio.desc(), Sincronizacao.id.desc()
    )
    if sucesso is not None:
        consulta = consulta.where(Sincronizacao.sucesso.is_(sucesso))
    if tipo is not None:
        consulta = consulta.where(Sincronizacao.tipo == tipo)
    return sessao.scalar(consulta.limit(1))


def _venceu(
    registro: Sincronizacao | None, intervalo: timedelta, agora: datetime
) -> bool:
    return registro is None or agora - registro.inicio >= intervalo


def _falhou_ha_pouco(sessao: Session, agora: datetime) -> bool:
    falha = ultima(sessao, sucesso=False, tipo=Tipo.TABELA)
    return falha is not None and not _venceu(falha, ESPERA_APOS_FALHA, agora)


def _cota_baixa(sessao: Session, agora: datetime) -> bool:
    registro = ultima(sessao)
    if registro is None or registro.cota_restante is None:
        return False
    # A cota da Goal API recomeça à meia-noite em UTC.
    mesmo_dia = registro.inicio.astimezone(UTC).date() == agora.astimezone(UTC).date()
    return mesmo_dia and registro.cota_restante < COTA_RESERVADA
