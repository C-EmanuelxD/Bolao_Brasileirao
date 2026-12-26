from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.auth.models import Perfil, Usuario
from app.modules.participantes.models import Convite


def listar_convites(sessao: Session) -> list[Convite]:
    return list(sessao.scalars(select(Convite).order_by(Convite.id.desc())))


def convite_por_token(
    sessao: Session, token_hash: str, travar: bool = False
) -> Convite | None:
    consulta = select(Convite).where(Convite.token_hash == token_hash)
    return sessao.scalar(consulta.with_for_update() if travar else consulta)


def listar_usuarios(sessao: Session) -> list[Usuario]:
    return list(sessao.scalars(select(Usuario).order_by(Usuario.nome, Usuario.id)))


def travar_admins_ativos(sessao: Session) -> list[Usuario]:
    """Trava as linhas para dois administradores não se rebaixarem ao mesmo tempo."""
    return list(
        sessao.scalars(
            select(Usuario)
            .where(Usuario.perfil == Perfil.ADMIN, Usuario.ativo)
            .order_by(Usuario.id)
            .with_for_update()
        )
    )
