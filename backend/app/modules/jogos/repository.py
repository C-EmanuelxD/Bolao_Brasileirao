from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.modules.jogos.models import Classificacao, Clube, Jogo
from app.services.resultados.base import EstadoJogo

FINALIZADOS = (EstadoJogo.ENCERRADO, EstadoJogo.CANCELADO)


def listar_clubes(sessao: Session) -> list[Clube]:
    return list(sessao.scalars(select(Clube).order_by(Clube.nome)))


def listar_jogos(sessao: Session, rodada: int | None = None) -> list[Jogo]:
    consulta = select(Jogo).order_by(Jogo.rodada, Jogo.inicio, Jogo.id)
    if rodada is not None:
        consulta = consulta.where(Jogo.rodada == rodada)
    return list(sessao.scalars(consulta))


def buscar_jogo(sessao: Session, jogo_id: int) -> Jogo | None:
    return sessao.get(Jogo, jogo_id, options=[selectinload(Jogo.historico)])


def listar_adiados(sessao: Session) -> list[Jogo]:
    """Jogos adiados que ainda não foram disputados, com ou sem nova data."""
    return list(
        sessao.scalars(
            select(Jogo)
            .where(
                Jogo.foi_adiado,
                Jogo.estado.in_((EstadoJogo.ADIADO, EstadoJogo.AGENDADO)),
            )
            .order_by(Jogo.inicio.nulls_last(), Jogo.id)
        )
    )


def numero_rodada_atual(sessao: Session) -> int | None:
    """Rodada do próximo jogo a terminar. Adiados não prendem a rodada antiga."""
    atual = sessao.scalar(
        select(Jogo.rodada)
        .where(
            Jogo.estado.not_in((*FINALIZADOS, EstadoJogo.ADIADO)),
            Jogo.foi_adiado.is_(False),
            Jogo.cancelamento_pendente.is_(False),
        )
        .order_by(Jogo.inicio.nulls_last(), Jogo.rodada)
        .limit(1)
    )
    return atual or sessao.scalar(
        select(Jogo.rodada).order_by(Jogo.rodada.desc()).limit(1)
    )


def listar_classificacao(sessao: Session) -> list[Classificacao]:
    return list(sessao.scalars(select(Classificacao).order_by(Classificacao.posicao)))


def tamanho_da_classificacao(sessao: Session) -> tuple[int, int]:
    """Quantos clubes estão gravados e a soma dos jogos deles."""
    clubes, jogos = sessao.execute(
        select(func.count(), func.coalesce(func.sum(Classificacao.jogos), 0))
    ).one()
    return clubes, jogos


def primeiro_prazo(sessao: Session) -> datetime | None:
    return sessao.scalar(
        select(func.min(Jogo.prazo_palpite)).where(Jogo.estado != EstadoJogo.CANCELADO)
    )


def inicio_da_rodada(sessao: Session, rodada: int) -> datetime | None:
    return sessao.scalar(select(func.min(Jogo.inicio)).where(Jogo.rodada == rodada))


def algum_jogo_comecou(sessao: Session) -> bool:
    """Um início falso, já corrigido, não conta: senão travaria as regras para sempre."""
    return bool(
        sessao.scalar(
            select(
                exists().where(
                    Jogo.comecou_em.is_not(None),
                    Jogo.estado.not_in((EstadoJogo.AGENDADO, EstadoJogo.ADIADO)),
                )
            )
        )
    )


def clubes_por_externo(sessao: Session) -> dict[str, Clube]:
    return {c.externo_id: c for c in sessao.scalars(select(Clube))}


def jogos_por_externo(sessao: Session, ids: Iterable[str]) -> dict[str, Jogo]:
    # A trava impede que uma correção do administrador, feita neste instante, se perca.
    # key_share deixa os palpites continuarem entrando.
    consulta = (
        select(Jogo)
        .where(Jogo.externo_id.in_(list(ids)))
        .order_by(Jogo.id)
        .with_for_update(of=Jogo, key_share=True)
    )
    return {j.externo_id: j for j in sessao.scalars(consulta)}


def travar_jogo(sessao: Session, jogo_id: int) -> Jogo | None:
    return sessao.scalar(
        select(Jogo)
        .where(Jogo.id == jogo_id)
        .with_for_update(of=Jogo, key_share=True)
        .execution_options(populate_existing=True)
    )


def listar_corrigidos_e_cancelamentos(sessao: Session) -> list[Jogo]:
    return list(
        sessao.scalars(
            select(Jogo)
            .where(or_(Jogo.corrigido_em.is_not(None), Jogo.cancelamento_pendente))
            .order_by(Jogo.inicio.nulls_last(), Jogo.id)
        )
    )


def substituir_classificacao(sessao: Session, linhas: list[Classificacao]) -> None:
    sessao.execute(delete(Classificacao))
    sessao.add_all(linhas)


def existe_jogo(sessao: Session) -> bool:
    return bool(sessao.scalar(select(exists().where(Jogo.id.is_not(None)))))


def existe_jogo_entre(sessao: Session, inicio: datetime, fim: datetime) -> bool:
    return bool(
        sessao.scalar(select(exists().where(Jogo.inicio >= inicio, Jogo.inicio < fim)))
    )


def existe_jogo_em_aberto(sessao: Session, desde: datetime, ate: datetime) -> bool:
    """Algum jogo com horário no intervalo que ainda não terminou?"""
    inicio = primeiro_inicio_em_aberto(sessao, desde)
    return inicio is not None and inicio <= ate


def primeiro_inicio_em_aberto(sessao: Session, desde: datetime) -> datetime | None:
    return sessao.scalar(
        select(func.min(Jogo.inicio)).where(
            Jogo.inicio >= desde,
            Jogo.estado.not_in(FINALIZADOS),
            Jogo.cancelamento_pendente.is_(False),
        )
    )


def primeiro_inicio(sessao: Session, desde: datetime) -> datetime | None:
    return sessao.scalar(select(func.min(Jogo.inicio)).where(Jogo.inicio >= desde))


def proxima_virada(sessao: Session, agora: datetime) -> datetime | None:
    """Quando o próximo jogo começa ou o próximo prazo de palpite vence."""
    momentos = sessao.execute(
        select(
            *(
                func.min(coluna).filter(coluna > agora)
                for coluna in (Jogo.inicio, Jogo.prazo_palpite)
            )
        )
    ).one()
    return min((m for m in momentos if m is not None), default=None)
