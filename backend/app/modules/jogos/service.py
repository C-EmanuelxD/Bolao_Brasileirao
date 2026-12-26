import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.core.tempo import limites_do_dia
from app.modules.auditoria import service as auditoria
from app.modules.auditoria.models import Acao
from app.modules.auth.models import Usuario
from app.modules.homologacao import trava
from app.modules.jogos import repository
from app.modules.jogos.models import Classificacao, Clube, Jogo, JogoHistorico
from app.modules.jogos.schemas import (
    ClassificacaoSaida,
    ClubeSaida,
    CorrecaoEntrada,
    EstadoExibido,
    FonteSaida,
    HistoricoSaida,
    JogoDetalhe,
    JogoSaida,
    MotivoPendencia,
    PendenciaSaida,
    PreviaEntrada,
    RodadaSaida,
)
from app.modules.sincronizacao.eventos import eventos
from app.services.resultados.base import (
    COM_PLACAR,
    EM_JOGO,
    ClubeExterno,
    EstadoJogo,
    JogoExterno,
    LinhaClassificacao,
    Zona,
)

logger = logging.getLogger(__name__)

SEM_COMECAR = (EstadoJogo.AGENDADO, EstadoJogo.ADIADO)


# Leitura


def estado_exibido(jogo: Jogo, agora: datetime) -> EstadoExibido:
    nao_comecou = jogo.estado in SEM_COMECAR
    if nao_comecou and jogo.inicio is not None and jogo.inicio <= agora:
        return EstadoExibido.ATRASADO
    return EstadoExibido(jogo.estado.value)


def palpite_aberto(jogo: Jogo, agora: datetime) -> bool:
    return (
        jogo.estado in SEM_COMECAR
        and jogo.comecou_em is None
        and (jogo.prazo_palpite is None or agora < jogo.prazo_palpite)
    )


@dataclass(frozen=True)
class Campeonato:
    # Quando fecham o palpite de campeão e as regras do bolão (RN03, RN13).
    fecha_em: datetime | None
    fechado: bool
    # Algum jogo começou de fato: já se pode mostrar o campeão de cada um.
    em_andamento: bool


def campeonato(sessao: Session, agora: datetime) -> Campeonato:
    fecha_em = repository.primeiro_prazo(sessao)
    em_andamento = repository.algum_jogo_comecou(sessao)
    venceu = fecha_em is not None and fecha_em <= agora
    return Campeonato(fecha_em, venceu or em_andamento, em_andamento)


def jogo_saida(jogo: Jogo, agora: datetime) -> JogoSaida:
    return JogoSaida(**_campos(jogo, agora))


def _campos(jogo: Jogo, agora: datetime) -> dict:
    campos = {
        nome: getattr(jogo, nome)
        for nome in JogoSaida.model_fields
        if nome not in ("estado", "palpite_aberto", "corrigido")
    }
    return {
        **campos,
        "estado": estado_exibido(jogo, agora),
        "palpite_aberto": palpite_aberto(jogo, agora),
        "corrigido": jogo.corrigido_em is not None,
        "mandante": ClubeSaida.model_validate(jogo.mandante),
        "visitante": ClubeSaida.model_validate(jogo.visitante),
    }


def listar_jogos(
    sessao: Session, agora: datetime, rodada: int | None, estado: EstadoExibido | None
) -> list[JogoSaida]:
    """O filtro "ao_vivo" traz também quem está no intervalo."""
    jogos = [jogo_saida(j, agora) for j in repository.listar_jogos(sessao, rodada)]
    if estado is EstadoExibido.AO_VIVO:
        return [j for j in jogos if j.estado.value in EM_JOGO]
    return [j for j in jogos if estado is None or j.estado is estado]


def listar_adiados(sessao: Session, agora: datetime) -> list[JogoSaida]:
    return [jogo_saida(j, agora) for j in repository.listar_adiados(sessao)]


def detalhar_jogo(sessao: Session, agora: datetime, jogo_id: int) -> JogoDetalhe | None:
    jogo = repository.buscar_jogo(sessao, jogo_id)
    if jogo is None:
        return None
    historico = [HistoricoSaida.model_validate(h) for h in jogo.historico]
    return JogoDetalhe(**_campos(jogo, agora), historico=historico)


def rodada_atual(sessao: Session, agora: datetime) -> RodadaSaida | None:
    numero = repository.numero_rodada_atual(sessao)
    if numero is None:
        return None
    jogos = listar_jogos(sessao, agora, numero, None)
    finais = (EstadoExibido.ENCERRADO, EstadoExibido.CANCELADO)
    concluidos = sum(j.estado in finais for j in jogos)
    return RodadaSaida(
        rodada=numero,
        total_jogos=len(jogos),
        jogos_concluidos=concluidos,
        parcial=concluidos < len(jogos),
        jogos=jogos,
    )


def classificacao(sessao: Session) -> list[ClassificacaoSaida]:
    linhas = repository.listar_classificacao(sessao)
    comecou = any(linha.jogos for linha in linhas)
    return [
        ClassificacaoSaida(
            clube=ClubeSaida.model_validate(linha.clube),
            saldo_gols=linha.gols_pro - linha.gols_contra,
            zona=linha.clube.zona_corrigida or (linha.zona if comecou else None),
            zona_corrigida=linha.clube.zona_corrigida is not None,
            **{
                nome: getattr(linha, nome)
                for nome in ClassificacaoSaida.model_fields
                if nome not in ("clube", "saldo_gols", "zona", "zona_corrigida")
            },
        )
        for linha in linhas
    ]


def corrigir_zona(
    sessao: Session, clube_id: int, zona: Zona | None, admin: Usuario, agora: datetime
) -> None:
    clube = sessao.get(Clube, clube_id)
    if clube is None:
        raise ErroApi(404, "Clube não encontrado")
    if clube.zona_corrigida is zona:
        return
    auditoria.registrar(
        sessao,
        admin,
        Acao.ZONA_CORRIGIDA,
        clube.id,
        {"zona": clube.zona_corrigida},
        {"zona": zona},
        agora,
    )
    clube.zona_corrigida = zona
    sessao.commit()


# Gravação do que vem do fornecedor


@dataclass
class Mudancas:
    criados: int = 0
    alterados: list[int] = field(default_factory=list)
    encerrados: int = 0
    ignorados: int = 0


def aplicar_jogos(
    sessao: Session, externos: list[JogoExterno], agora: datetime
) -> Mudancas:
    """Grava os jogos recebidos. Repetir a mesma entrada não altera nada."""
    clubes = repository.clubes_por_externo(sessao)
    existentes = repository.jogos_por_externo(sessao, (e.id for e in externos))
    mudancas = Mudancas()

    for externo in externos:
        mandante = _gravar_clube(sessao, clubes, externo.mandante)
        visitante = _gravar_clube(sessao, clubes, externo.visitante)
        jogo = existentes.get(externo.id)
        if jogo is None:
            jogo = Jogo(
                externo_id=externo.id,
                rodada=externo.rodada,
                mandante=mandante,
                visitante=visitante,
                inicio=externo.inicio,
                prazo_palpite=externo.inicio,
                estado=EstadoJogo.AGENDADO,
                foi_adiado=False,
                cancelamento_pendente=False,
                atualizado_em=agora,
                fonte_atualizada_em=externo.atualizado_em,
            )
            _atualizar(jogo, externo, agora)
            sessao.add(jogo)
            mudancas.criados += 1
            continue

        if _atrasado(jogo, externo):
            mudancas.ignorados += 1
            continue

        estado_antes, inicio_antes = jogo.estado, jogo.inicio
        placar_antes = (jogo.gols_mandante, jogo.gols_visitante)
        _atualizar(jogo, externo, agora)
        if sessao.is_modified(jogo):
            mudancas.alterados.append(jogo.id)
        placar = (jogo.gols_mandante, jogo.gols_visitante)
        if (jogo.estado, placar) != (estado_antes, placar_antes):
            logger.info(
                "Jogo %s: %s %s x %s %s, %s, minuto %s, dado de %s",
                jogo.id,
                jogo.mandante.nome,
                *placar,
                jogo.visitante.nome,
                jogo.estado,
                jogo.minuto,
                externo.atualizado_em,
            )
        _guardar_historico(sessao, jogo, estado_antes, inicio_antes, agora)
        if (
            jogo.estado is EstadoJogo.ENCERRADO
            and estado_antes is not EstadoJogo.ENCERRADO
        ):
            mudancas.encerrados += 1
        jogo.atualizado_em = agora
        if externo.atualizado_em is not None:
            jogo.fonte_atualizada_em = externo.atualizado_em

    if mudancas.ignorados:
        logger.info("%s jogos ignorados por dado atrasado", mudancas.ignorados)
    sessao.flush()
    return mudancas


def _guardar_historico(
    sessao: Session,
    jogo: Jogo,
    estado_antes: EstadoJogo,
    inicio_antes: datetime | None,
    agora: datetime,
) -> None:
    if (jogo.estado, jogo.inicio) == (estado_antes, inicio_antes):
        return
    sessao.add(
        JogoHistorico(
            jogo_id=jogo.id,
            inicio_anterior=inicio_antes,
            inicio_novo=jogo.inicio,
            estado_anterior=estado_antes,
            estado_novo=jogo.estado,
            registrado_em=agora,
        )
    )


def _atrasado(jogo: Jogo, externo: JogoExterno) -> bool:
    """O fornecedor guarda respostas em cache e pode devolver um placar já superado."""
    return (
        externo.atualizado_em is not None
        and jogo.fonte_atualizada_em is not None
        and externo.atualizado_em < jogo.fonte_atualizada_em
    )


def _gravar_clube(
    sessao: Session, clubes: dict[str, Clube], externo: ClubeExterno
) -> Clube:
    clube = clubes.get(externo.id)
    if clube is None:
        clube = Clube(externo_id=externo.id)
        sessao.add(clube)
        clubes[externo.id] = clube
    if clube.nome != externo.nome:
        clube.nome = externo.nome
    if externo.escudo and clube.escudo != externo.escudo:
        clube.escudo = externo.escudo
    return clube


def _atribuir(jogo: Jogo, **valores: object) -> None:
    """Só atribui o que mudou, para o SQLAlchemy apontar apenas mudanças reais."""
    for nome, valor in valores.items():
        if getattr(jogo, nome) != valor:
            setattr(jogo, nome, valor)


def _novo_prazo(
    inicio: datetime | None, prazo_anterior: datetime | None, agora: datetime
) -> datetime | None:
    """Atraso no mesmo dia não reabre palpites; mudar de dia reabre (RN05, RN15)."""
    if inicio is None or prazo_anterior is None or prazo_anterior > agora:
        return inicio
    comeco, fim = limites_do_dia(prazo_anterior)
    return prazo_anterior if comeco <= inicio < fim else inicio


def _fonte_tem_novidade(jogo: Jogo, externo: JogoExterno) -> bool:
    """Correção de data ou adiamento vale até a API trazer outra informação.

    Sem isso, um jogo marcado à mão como adiado aceitaria palpites depois de começar.
    Placar e cancelamento corrigidos só mudam pelo administrador (UC18).
    """
    if jogo.estado not in SEM_COMECAR or None in (externo.estado, jogo.fonte_estado):
        return False
    # A API insistindo que um jogo começou, depois de o administrador negar.
    if externo.estado in COM_PLACAR and jogo.fonte_estado in COM_PLACAR:
        return False
    return (externo.estado, externo.inicio) != (jogo.fonte_estado, jogo.fonte_inicio)


def _atualizar(jogo: Jogo, externo: JogoExterno, agora: datetime) -> None:
    if jogo.corrigido_em is not None and _fonte_tem_novidade(jogo, externo):
        logger.info("Jogo %s: a API mudou e substitui a correção", jogo.id)
        jogo.corrigido_em = None
    if externo.estado is not None:
        _atribuir(
            jogo,
            fonte_estado=externo.estado,
            fonte_inicio=externo.inicio,
            fonte_gols_mandante=externo.gols_mandante,
            fonte_gols_visitante=externo.gols_visitante,
        )
    if jogo.corrigido_em is not None:
        return

    # A rodada não é atualizada: jogo adiado continua na rodada original (RN17).
    if externo.estadio:
        _atribuir(jogo, estadio=externo.estadio)

    if externo.estado is EstadoJogo.CANCELADO:
        _atribuir(jogo, cancelamento_pendente=True)
        return
    if externo.estado is None:
        return
    _atribuir(jogo, cancelamento_pendente=False)

    # Jogo que ficou sem data ainda pode voltar para o mesmo dia do prazo vencido.
    prazo_anterior = jogo.prazo_palpite or jogo.data_anulada

    if externo.estado is EstadoJogo.ADIADO:
        if jogo.estado is not EstadoJogo.ADIADO:
            _atribuir(jogo, data_anulada=jogo.inicio, foi_adiado=True)
        # Enquanto a API repetir a data que caiu, o jogo está com data a definir.
        nova_data = None if externo.inicio == jogo.data_anulada else externo.inicio
        _atribuir(jogo, inicio=nova_data)
    else:
        _atribuir(jogo, inicio=externo.inicio, data_anulada=None)

    _atribuir(
        jogo, estado=externo.estado, periodo=externo.periodo, minuto=externo.minuto
    )

    _atribuir(jogo, prazo_palpite=_novo_prazo(jogo.inicio, prazo_anterior, agora))
    if jogo.comecou_em is None and externo.estado in COM_PLACAR:
        jogo.comecou_em = agora

    if externo.estado not in COM_PLACAR:
        _atribuir(jogo, gols_mandante=None, gols_visitante=None)
    elif externo.gols_mandante is not None and externo.gols_visitante is not None:
        _atribuir(
            jogo,
            gols_mandante=externo.gols_mandante,
            gols_visitante=externo.gols_visitante,
        )


# Correção pelo administrador


def corrigir(
    sessao: Session,
    jogo_id: int,
    dados: CorrecaoEntrada,
    admin: Usuario,
    agora: datetime,
) -> JogoDetalhe:
    jogo = _travar(sessao, jogo_id)
    antes, estado_antes, inicio_antes = _resumo(jogo), jogo.estado, jogo.inicio
    aplicar_correcao(jogo, dados, agora)
    _guardar_historico(sessao, jogo, estado_antes, inicio_antes, agora)
    auditoria.registrar(
        sessao,
        admin,
        Acao.RESULTADO_CORRIGIDO,
        jogo.id,
        antes,
        _resumo(jogo),
        agora,
        dados.motivo,
    )
    return _concluir_correcao(sessao, jogo, agora)


def aplicar_correcao(jogo: Jogo, dados: PreviaEntrada, agora: datetime) -> None:
    """Valida e muda o jogo, sem gravar. A prévia do ranking usa a mesma função."""
    antes, novo_inicio = _resumo(jogo), jogo.inicio
    if dados.estado is EstadoJogo.ADIADO:
        novo_inicio = dados.inicio
    elif dados.estado is EstadoJogo.AGENDADO:
        novo_inicio = dados.inicio or jogo.inicio
        if novo_inicio is None:
            raise ErroApi(422, "Informe a data do jogo")

    if dados.estado in COM_PLACAR and jogo.comecou_em is None:
        # Marcar o início revela os palpites de todos, e isso não tem volta.
        if jogo.inicio is None or jogo.inicio > agora:
            raise ErroApi(
                409, "Este jogo ainda não chegou ao horário. Corrija a data primeiro"
            )
        jogo.comecou_em = agora

    if dados.estado is EstadoJogo.ADIADO and jogo.estado is not EstadoJogo.ADIADO:
        jogo.data_anulada, jogo.foi_adiado = jogo.inicio, True
    prazo_anterior = jogo.prazo_palpite or jogo.data_anulada
    if dados.estado is EstadoJogo.AGENDADO:
        if novo_inicio == jogo.data_anulada:  # o adiamento não valeu
            jogo.foi_adiado = False
        jogo.data_anulada = None

    recusa_cancelamento = jogo.cancelamento_pendente
    jogo.estado, jogo.inicio = dados.estado, novo_inicio
    jogo.gols_mandante = dados.gols_mandante
    jogo.gols_visitante = dados.gols_visitante
    if _resumo(jogo) == antes and not recusa_cancelamento:
        raise ErroApi(409, "O jogo já está assim")

    if dados.estado in SEM_COMECAR:
        jogo.prazo_palpite = _novo_prazo(novo_inicio, prazo_anterior, agora)
    jogo.periodo = jogo.minuto = None
    jogo.cancelamento_pendente = False
    jogo.corrigido_em = jogo.atualizado_em = agora


def desfazer_correcao(
    sessao: Session, jogo_id: int, motivo: str, admin: Usuario, agora: datetime
) -> JogoDetalhe:
    """O jogo volta a seguir a API. Os dados dela chegam na sincronização seguinte."""
    jogo = _travar(sessao, jogo_id)
    if jogo.corrigido_em is None:
        raise ErroApi(409, "Este jogo não tem correção para desfazer")
    antes, estado_antes = _resumo(jogo), jogo.estado
    jogo.corrigido_em = None
    if jogo.estado is EstadoJogo.CANCELADO:
        comecou = jogo.comecou_em is not None
        jogo.estado = EstadoJogo.INTERROMPIDO if comecou else EstadoJogo.AGENDADO
    _guardar_historico(sessao, jogo, estado_antes, jogo.inicio, agora)
    auditoria.registrar(
        sessao,
        admin,
        Acao.CORRECAO_DESFEITA,
        jogo.id,
        antes,
        None,
        agora,
        motivo,
    )
    return _concluir_correcao(sessao, jogo, agora)


def _travar(sessao: Session, jogo_id: int) -> Jogo:
    trava.travar_aberto(sessao)
    jogo = repository.travar_jogo(sessao, jogo_id)
    if jogo is None:
        raise ErroApi(404, "Jogo não encontrado")
    return jogo


def _concluir_correcao(sessao: Session, jogo: Jogo, agora: datetime) -> JogoDetalhe:
    sessao.commit()
    eventos.publicar({"tipo": "jogos_atualizados", "jogos": [jogo.id]})
    sessao.expire(jogo, ["historico"])
    detalhe = detalhar_jogo(sessao, agora, jogo.id)
    assert detalhe is not None
    return detalhe


def _resumo(jogo: Jogo) -> dict:
    return {
        "estado": jogo.estado,
        "gols_mandante": jogo.gols_mandante,
        "gols_visitante": jogo.gols_visitante,
        "inicio": jogo.inicio.astimezone(UTC).isoformat() if jogo.inicio else None,
    }


def pendencias(sessao: Session, agora: datetime) -> list[PendenciaSaida]:
    """Jogos que esperam uma decisão do administrador."""
    lista = []
    for jogo in repository.listar_corrigidos_e_cancelamentos(sessao):
        if jogo.cancelamento_pendente:
            motivo = MotivoPendencia.CANCELAMENTO_A_CONFIRMAR
        elif _diverge_da_fonte(jogo):
            motivo = MotivoPendencia.DIVERGENCIA
        else:
            continue
        lista.append(
            PendenciaSaida(
                motivo=motivo,
                jogo=jogo_saida(jogo, agora),
                fonte=FonteSaida(
                    estado=jogo.fonte_estado or EstadoJogo.CANCELADO,
                    inicio=jogo.fonte_inicio,
                    gols_mandante=jogo.fonte_gols_mandante,
                    gols_visitante=jogo.fonte_gols_visitante,
                ),
            )
        )
    return lista


def _diverge_da_fonte(jogo: Jogo) -> bool:
    if jogo.fonte_estado is None:
        return False
    # Quem corrigiu o placar com o jogo ao vivo não precisa ser avisado do intervalo.
    em_jogo = jogo.fonte_estado in EM_JOGO and jogo.estado in EM_JOGO
    if jogo.fonte_estado is not jogo.estado and not em_jogo:
        return True
    if jogo.estado in COM_PLACAR:
        fonte = (jogo.fonte_gols_mandante, jogo.fonte_gols_visitante)
        return fonte != (jogo.gols_mandante, jogo.gols_visitante)
    return jogo.estado in SEM_COMECAR and jogo.fonte_inicio != jogo.inicio


# Classificação do Brasileirão


def aplicar_classificacao(
    sessao: Session, linhas: list[LinhaClassificacao], agora: datetime
) -> None:
    clubes = repository.clubes_por_externo(sessao)
    novas = {
        linha.clube_id: Classificacao(
            clube_id=clubes[linha.clube_id].id,
            posicao=linha.posicao,
            pontos=linha.pontos,
            jogos=linha.jogos,
            vitorias=linha.vitorias,
            empates=linha.empates,
            derrotas=linha.derrotas,
            gols_pro=linha.gols_pro,
            gols_contra=linha.gols_contra,
            zona=linha.zona,
            atualizado_em=agora,
        )
        for linha in linhas
        if linha.clube_id in clubes
    }
    if not novas:
        logger.warning("Classificação ignorada: nenhum clube conhecido")
        return
    # O fornecedor troca a tabela final pela da temporada seguinte, zerada, e pode
    # devolver respostas velhas. Número igual é aceito: pontos podem ser corrigidos.
    clubes_antes, jogos_antes = repository.tamanho_da_classificacao(sessao)
    jogos_agora = sum(linha.jogos for linha in novas.values())
    if len(novas) < clubes_antes or jogos_agora < jogos_antes:
        logger.warning(
            "Classificação ignorada: %s clubes e %s jogos, contra %s e %s já gravados",
            len(novas),
            jogos_agora,
            clubes_antes,
            jogos_antes,
        )
        return
    repository.substituir_classificacao(sessao, list(novas.values()))
