"""Confere, publica e reabre o resultado final do bolão (RN14, UC15 e UC22)."""

import hashlib
import logging
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.erros import ErroApi
from app.modules.auditoria import service as auditoria
from app.modules.auditoria.models import Acao
from app.modules.auth.models import Usuario
from app.modules.auth.schemas import Leitor
from app.modules.homologacao import repository, trava
from app.modules.homologacao.models import Resultado, ResultadoLinha
from app.modules.homologacao.schemas import (
    Alerta,
    Bloqueio,
    ConferenciaSaida,
    HomologarEntrada,
    ItemAlerta,
    ItemBloqueio,
    LinhaFinal,
    ResultadoSaida,
)
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Clube, Jogo
from app.modules.jogos.schemas import ClubeSaida, JogoSaida, MotivoPendencia
from app.modules.pagamentos import repository as pagamentos_repository
from app.modules.pagamentos import service as pagamentos_service
from app.modules.pagamentos.models import SituacaoPagamento
from app.modules.pagamentos.schemas import PremiosSaida
from app.modules.palpites.schemas import PessoaSaida
from app.modules.ranking import repository as ranking_repository
from app.modules.ranking import service as ranking_service
from app.modules.ranking.service import Apuracao
from app.modules.sincronizacao import service as sincronizacao
from app.modules.sincronizacao.eventos import eventos
from app.services.email.base import FalhaEnvio, ServicoEmail
from app.services.resultados.base import EstadoJogo

logger = logging.getLogger(__name__)

# 38 rodadas de 10 jogos.
TOTAL_DE_JOGOS = 380
# Neste prazo, o fornecedor ainda pode corrigir um placar.
PLACAR_RECENTE = timedelta(hours=24)
# No começo do campeonato faltam centenas de jogos: a resposta traz só os primeiros.
MAXIMO_DE_JOGOS_NA_LISTA = 50
FINAIS = (EstadoJogo.ENCERRADO, EstadoJogo.CANCELADO)


# Resultado publicado


def consultar(
    sessao: Session, usuario: Usuario | Leitor, agora: datetime
) -> ResultadoSaida:
    resultado = repository.obter(sessao)
    if resultado is None:
        return ResultadoSaida(agora=agora, homologado_em=None)
    linhas = _linhas_publicadas(sessao)
    acertaram = ranking_repository.quem_escolheu(sessao, resultado.campeao_id)
    return ResultadoSaida(
        agora=agora,
        homologado_em=resultado.homologado_em,
        campeao=_clube(sessao, resultado.campeao_id),
        acertaram_campeao=[x.pessoa for x in linhas if x.pessoa.id in acertaram],
        participantes=len(linhas),
        podio=[x for x in linhas if x.posicao <= 3],
        premiados=[x for x in linhas if x.premio_centavos],
        premios=_premios(sessao, linhas),
        minha_linha=next((x for x in linhas if x.pessoa.id == usuario.id), None),
    )


def _linhas_publicadas(sessao: Session) -> list[LinhaFinal]:
    return [
        LinhaFinal(
            posicao=linha.posicao,
            pessoa=PessoaSaida(id=linha.usuario_id, nome=nome),
            pontos=linha.pontos,
            bonus_campeao=linha.bonus_campeao,
            total=linha.pontos + linha.bonus_campeao,
            exatos=linha.exatos,
            certos=linha.certos,
            premio_centavos=linha.premio_centavos,
        )
        for linha, nome in repository.linhas(sessao)
    ]


def _premios(sessao: Session, linhas: list[LinhaFinal]) -> PremiosSaida:
    """Regras e pagamentos estão travados, então a conta é a mesma da publicação."""
    premios = pagamentos_service.premios(sessao)
    total = sum(p.valor_centavos for p in premios.premios)
    entregue = sum(x.premio_centavos or 0 for x in linhas)
    return premios.model_copy(update={"sem_dono_centavos": total - entregue})


def _clube(sessao: Session, clube_id: int | None) -> ClubeSaida | None:
    if clube_id is None:
        return None
    clube = sessao.get(Clube, clube_id)
    if clube is None:
        raise ErroApi(404, "Clube não encontrado")
    return ClubeSaida.model_validate(clube)


# Conferência


def conferir(
    sessao: Session, campeao_id: int | None, agora: datetime
) -> ConferenciaSaida:
    """Mostra o que seria publicado e o que falta. Não grava nada."""
    jogos = jogos_repository.listar_jogos(sessao)
    concluidos = sum(j.estado in FINAIS for j in jogos)
    resultado = repository.obter(sessao)
    if resultado is not None:
        return _conferencia_publicada(sessao, resultado, len(jogos), concluidos, agora)

    sugerido = _lider_confiavel(sessao, jogos)
    escolhido = campeao_id or sugerido
    campeao = _clube(sessao, escolhido)
    apuracao = ranking_service.apurar(sessao, escolhido)
    linhas = _linhas_apuradas(apuracao)
    bloqueios = _bloqueios(sessao, jogos, escolhido, agora)
    return ConferenciaSaida(
        agora=agora,
        homologado_em=None,
        pode_homologar=not bloqueios,
        codigo=None if bloqueios else _codigo(escolhido, apuracao),
        jogos_cadastrados=len(jogos),
        jogos_concluidos=concluidos,
        bloqueios=bloqueios,
        avisos=_avisos(sessao, jogos, apuracao, agora),
        campeao_sugerido=_clube(sessao, sugerido),
        campeao=campeao,
        exige_motivo=escolhido is not None and escolhido != sugerido,
        acertaram_campeao=[
            x.pessoa for x in linhas if x.pessoa.id in apuracao.acertaram_campeao
        ],
        linhas=linhas,
        premios=_premios(sessao, linhas),
    )


def _conferencia_publicada(
    sessao: Session, resultado: Resultado, total: int, concluidos: int, agora: datetime
) -> ConferenciaSaida:
    linhas = _linhas_publicadas(sessao)
    acertaram = ranking_repository.quem_escolheu(sessao, resultado.campeao_id)
    return ConferenciaSaida(
        agora=agora,
        homologado_em=resultado.homologado_em,
        pode_homologar=False,
        codigo=None,
        jogos_cadastrados=total,
        jogos_concluidos=concluidos,
        bloqueios=[],
        avisos=[],
        campeao_sugerido=None,
        campeao=_clube(sessao, resultado.campeao_id),
        exige_motivo=False,
        acertaram_campeao=[x.pessoa for x in linhas if x.pessoa.id in acertaram],
        linhas=linhas,
        premios=_premios(sessao, linhas),
    )


def _lider_confiavel(sessao: Session, jogos: list[Jogo]) -> int | None:
    """O 1º da tabela, se ela já conta todos os jogos encerrados."""
    encerrados = sum(j.estado is EstadoJogo.ENCERRADO for j in jogos)
    _, jogos_na_tabela = jogos_repository.tamanho_da_classificacao(sessao)
    # Cada jogo aparece duas vezes, uma por clube.
    if jogos_na_tabela < 2 * encerrados:
        return None
    return ranking_repository.lider_do_campeonato(sessao)


def _linhas_apuradas(apuracao: Apuracao) -> list[LinhaFinal]:
    return [
        LinhaFinal(
            posicao=linha.posicao,
            pessoa=_pessoa(apuracao, linha.usuario_id),
            pontos=linha.definitivos + linha.provisorios,
            bonus_campeao=linha.bonus_campeao,
            total=linha.total,
            exatos=linha.exatos,
            certos=linha.certos,
            premio_centavos=apuracao.recebem.get(linha.usuario_id),
        )
        for linha in apuracao.linhas
    ]


def _pessoa(apuracao: Apuracao, usuario_id: int) -> PessoaSaida:
    return PessoaSaida(id=usuario_id, nome=apuracao.nomes[usuario_id])


def _codigo(campeao_id: int | None, apuracao: Apuracao) -> str:
    """Identifica o resultado visto pelo administrador."""
    partes = (
        campeao_id,
        sorted(apuracao.acertaram_campeao),
        apuracao.sem_dono_centavos,
        # Ordem fixa: a do ranking muda se alguém trocar de nome.
        sorted(
            (
                x.usuario_id,
                x.posicao,
                x.total,
                x.bonus_campeao,
                x.exatos,
                x.certos,
                apuracao.recebem.get(x.usuario_id, 0),
            )
            for x in apuracao.linhas
        ),
    )
    return hashlib.sha256(repr(partes).encode()).hexdigest()


def _bloqueios(
    sessao: Session, jogos: list[Jogo], campeao_id: int | None, agora: datetime
) -> list[ItemBloqueio]:
    itens: list[ItemBloqueio] = []

    def de_jogos(tipo: Bloqueio, mensagem: str, quais: list[Jogo]) -> None:
        if quais:
            itens.append(
                ItemBloqueio(
                    tipo=tipo,
                    mensagem=mensagem,
                    total=len(quais),
                    jogos=_saidas(quais, agora),
                )
            )

    if len(jogos) < TOTAL_DE_JOGOS:
        itens.append(
            ItemBloqueio(
                tipo=Bloqueio.JOGOS_NAO_IMPORTADOS,
                mensagem=f"Há {len(jogos)} de {TOTAL_DE_JOGOS} jogos cadastrados",
                total=TOTAL_DE_JOGOS - len(jogos),
            )
        )
    validos = sum(j.estado is not EstadoJogo.CANCELADO for j in jogos)
    if validos > TOTAL_DE_JOGOS:
        itens.append(
            ItemBloqueio(
                tipo=Bloqueio.JOGOS_REPETIDOS,
                mensagem="Há jogos a mais. Cancele os repetidos",
                total=validos - TOTAL_DE_JOGOS,
            )
        )
    de_jogos(
        Bloqueio.JOGOS_PENDENTES,
        "Há jogos que não terminaram",
        [j for j in jogos if j.estado not in FINAIS and not j.cancelamento_pendente],
    )
    de_jogos(
        Bloqueio.CANCELAMENTO_A_CONFIRMAR,
        "Há cancelamentos a confirmar",
        [j for j in jogos if j.cancelamento_pendente],
    )
    de_jogos(
        Bloqueio.ENCERRADO_SEM_PLACAR,
        "Há jogos encerrados sem placar",
        [
            j
            for j in jogos
            if j.estado is EstadoJogo.ENCERRADO
            and None in (j.gols_mandante, j.gols_visitante)
        ],
    )
    avisaram = [
        PessoaSaida(id=usuario.id, nome=usuario.nome)
        for usuario, pagamento in pagamentos_repository.listar(sessao)
        if pagamento and pagamento.situacao is SituacaoPagamento.AGUARDANDO
    ]
    if avisaram:
        itens.append(
            ItemBloqueio(
                tipo=Bloqueio.AVISO_DE_PAGAMENTO,
                mensagem="Há avisos de pagamento sem resposta. Confirme ou recuse",
                total=len(avisaram),
                pessoas=avisaram,
            )
        )
    if campeao_id is None:
        itens.append(
            ItemBloqueio(
                tipo=Bloqueio.CAMPEAO_INDEFINIDO,
                mensagem="A tabela do Brasileirão está incompleta. Escolha o campeão",
            )
        )
    return itens


def _avisos(
    sessao: Session, jogos: list[Jogo], apuracao: Apuracao, agora: datetime
) -> list[ItemAlerta]:
    itens: list[ItemAlerta] = []
    pendentes = [
        _pessoa(apuracao, linha.usuario_id)
        for linha in apuracao.linhas
        if linha.usuario_id not in apuracao.pagantes
    ]
    if pendentes:
        itens.append(
            ItemAlerta(
                tipo=Alerta.INSCRICOES_PENDENTES,
                mensagem="Quem não pagou fica fora dos prêmios",
                total=len(pendentes),
                pessoas=pendentes,
            )
        )
    divergentes = [
        p.jogo
        for p in jogos_service.pendencias(sessao, agora)
        if p.motivo is MotivoPendencia.DIVERGENCIA
    ]
    if divergentes:
        itens.append(
            ItemAlerta(
                tipo=Alerta.PLACAR_DIVERGENTE,
                mensagem="Há jogos corrigidos que diferem do fornecedor de placares",
                total=len(divergentes),
                jogos=divergentes[:MAXIMO_DE_JOGOS_NA_LISTA],
            )
        )
    recentes = [
        j
        for j in jogos
        if j.estado is EstadoJogo.ENCERRADO
        and j.inicio is not None
        and j.inicio > agora - PLACAR_RECENTE
    ]
    if recentes:
        itens.append(
            ItemAlerta(
                tipo=Alerta.JOGO_RECENTE,
                mensagem="Há jogos das últimas 24 horas, e o placar ainda pode mudar",
                total=len(recentes),
                jogos=_saidas(recentes, agora),
            )
        )
    if apuracao.sem_dono_centavos:
        itens.append(
            ItemAlerta(
                tipo=Alerta.PREMIO_SEM_DONO,
                mensagem="Há prêmio que ninguém pode receber",
                valor_centavos=apuracao.sem_dono_centavos,
            )
        )
    return itens


def _saidas(jogos: list[Jogo], agora: datetime) -> list[JogoSaida]:
    return [
        jogos_service.jogo_saida(j, agora) for j in jogos[:MAXIMO_DE_JOGOS_NA_LISTA]
    ]


# Publicação e reabertura


def homologar(
    sessao: Session, dados: HomologarEntrada, admin: Usuario, agora: datetime
) -> ResultadoSaida:
    trava.travar_aberto(sessao)
    if not sincronizacao.travar(sessao):
        raise ErroApi(
            409, "Os placares estão sendo atualizados. Tente de novo em instantes"
        )
    conferencia = conferir(sessao, dados.campeao_id, agora)
    if conferencia.bloqueios:
        motivos = "; ".join(b.mensagem for b in conferencia.bloqueios)
        raise ErroApi(409, f"Ainda não dá para publicar. {motivos}")
    if conferencia.exige_motivo and dados.motivo is None:
        raise ErroApi(422, "Explique por que o campeão não é o 1º da tabela")
    if conferencia.codigo != dados.codigo:
        raise ErroApi(409, "O resultado mudou. Confira de novo antes de publicar")

    repository.gravar(
        sessao,
        Resultado(
            id=1,
            campeao_id=dados.campeao_id,
            homologado_por=admin.id,
            homologado_em=agora,
        ),
        [
            ResultadoLinha(
                usuario_id=x.pessoa.id,
                posicao=x.posicao,
                pontos=x.pontos,
                bonus_campeao=x.bonus_campeao,
                exatos=x.exatos,
                certos=x.certos,
                premio_centavos=x.premio_centavos,
            )
            for x in conferencia.linhas
        ],
    )
    auditoria.registrar(
        sessao,
        admin,
        Acao.RESULTADO_HOMOLOGADO,
        None,
        None,
        _resumo(dados.campeao_id, conferencia.linhas),
        agora,
        dados.motivo,
    )
    sessao.commit()
    eventos.publicar({"tipo": "resultado_atualizado"})
    return consultar(sessao, admin, agora)


def reabrir(
    sessao: Session, motivo: str, admin: Usuario, agora: datetime
) -> ConferenciaSaida:
    trava.travar(sessao)
    resultado = repository.obter(sessao)
    if resultado is None:
        raise ErroApi(409, "Não há resultado publicado para reabrir")
    antes = _resumo(resultado.campeao_id, _linhas_publicadas(sessao))
    repository.apagar(sessao)
    auditoria.registrar(
        sessao, admin, Acao.RESULTADO_REABERTO, None, antes, None, agora, motivo
    )
    sessao.commit()
    eventos.publicar({"tipo": "resultado_atualizado"})
    return conferir(sessao, None, agora)


def _resumo(campeao_id: int, linhas: list[LinhaFinal]) -> dict:
    """Só códigos: o histórico não guarda nomes."""
    return {
        "campeao_id": campeao_id,
        "vencedores": [x.pessoa.id for x in linhas if x.posicao == 1],
        "premios_centavos": {
            str(x.pessoa.id): x.premio_centavos for x in linhas if x.premio_centavos
        },
    }


# E-mail


def montar_aviso(sessao: Session, resultado: ResultadoSaida) -> tuple[list[str], str]:
    """Destinatários e texto, lidos antes de a resposta sair."""
    vencedores = [x for x in resultado.podio if x.posicao == 1]
    nomes = [x.pessoa.nome for x in vencedores]
    if len(nomes) > 1:
        frase = f"{', '.join(nomes[:-1])} e {nomes[-1]} venceram o bolão, empatados"
    else:
        frase = f"{''.join(nomes)} venceu o bolão"
    pontos = f"{vencedores[0].total:,}".replace(",", ".") if vencedores else "0"
    texto = (
        "O resultado final do Bolão do Brasileirão saiu.\n\n"
        f"{frase}, com {pontos} pontos.\n\n"
        f"Veja o pódio e a sua posição:\n{settings.url_front}"
    )
    return repository.emails_dos_participantes(sessao), texto


def enviar_aviso(servico: ServicoEmail, destinatarios: list[str], texto: str) -> None:
    """Uma falha não impede os outros envios nem desfaz a publicação."""
    falhas = 0
    for email in destinatarios:
        try:
            servico.enviar(email, "Saiu o resultado do Bolão do Brasileirão", texto)
        except FalhaEnvio as erro:
            falhas += 1
            logger.error("Resultado não enviado por e-mail: %s", erro)
    logger.info("Resultado enviado a %s pessoas", len(destinatarios) - falhas)
