from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.auth.models import Usuario
from app.modules.jogos.models import Jogo
from app.modules.palpites.models import Palpite, PalpiteCampeao
from app.services.resultados.base import EstadoJogo


def travar_usuario(sessao: Session, usuario_id: int) -> None:
    """Faz dois aparelhos da mesma pessoa gravarem um de cada vez."""
    sessao.execute(
        select(Usuario.id)
        .where(Usuario.id == usuario_id)
        .with_for_update(key_share=True)
    )


def jogos_por_id(sessao: Session, ids: Iterable[int]) -> dict[int, Jogo]:
    return {j.id: j for j in sessao.scalars(select(Jogo).where(Jogo.id.in_(list(ids))))}


def palpites_da_pessoa(
    sessao: Session, usuario_id: int, jogos: Iterable[int]
) -> dict[int, Palpite]:
    consulta = select(Palpite).where(
        Palpite.usuario_id == usuario_id, Palpite.jogo_id.in_(list(jogos))
    )
    return {p.jogo_id: p for p in sessao.scalars(consulta)}


def jogos_abertos_sem_palpite(
    sessao: Session, usuario_id: int, agora: datetime
) -> list[Jogo]:
    """Mesma regra de palpite_aberto, do módulo de jogos."""
    consulta = (
        select(Jogo)
        .outerjoin(
            Palpite, (Palpite.jogo_id == Jogo.id) & (Palpite.usuario_id == usuario_id)
        )
        .where(
            Palpite.id.is_(None),
            Jogo.estado.in_((EstadoJogo.AGENDADO, EstadoJogo.ADIADO)),
            Jogo.comecou_em.is_(None),
            Jogo.cancelamento_pendente.is_(False),
            or_(Jogo.prazo_palpite.is_(None), Jogo.prazo_palpite > agora),
        )
        .order_by(Jogo.prazo_palpite.nulls_last(), Jogo.rodada, Jogo.id)
    )
    return list(sessao.scalars(consulta))


def pessoas_e_palpites(
    sessao: Session, jogo_id: int
) -> list[tuple[Usuario, Palpite | None]]:
    """Quem está ativo, mais quem saiu mas tinha palpitado."""
    consulta = (
        select(Usuario, Palpite)
        .outerjoin(
            Palpite, (Palpite.usuario_id == Usuario.id) & (Palpite.jogo_id == jogo_id)
        )
        .where(Usuario.participa, or_(Usuario.ativo, Palpite.id.is_not(None)))
        .order_by(Usuario.nome, Usuario.id)
    )
    return [(usuario, palpite) for usuario, palpite in sessao.execute(consulta)]


def pessoas_e_campeoes(
    sessao: Session,
) -> list[tuple[Usuario, PalpiteCampeao | None]]:
    consulta = (
        select(Usuario, PalpiteCampeao)
        .outerjoin(PalpiteCampeao, PalpiteCampeao.usuario_id == Usuario.id)
        .where(
            Usuario.participa,
            or_(Usuario.ativo, PalpiteCampeao.usuario_id.is_not(None)),
        )
        .order_by(Usuario.nome, Usuario.id)
    )
    return [(usuario, palpite) for usuario, palpite in sessao.execute(consulta)]
