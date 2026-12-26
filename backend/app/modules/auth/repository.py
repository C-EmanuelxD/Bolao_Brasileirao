from datetime import datetime

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.modules.auth.models import Sessao, TentativaLogin, TokenSenha, Usuario


def usuario_por_email(sessao: Session, email: str) -> Usuario | None:
    return sessao.scalar(select(Usuario).where(Usuario.email == email))


def usuario_da_sessao(
    sessao: Session, usuario_id: int, sessao_id: int, agora: datetime
) -> Usuario | None:
    """O usuário, se a conta e a sessão ainda valem."""
    return sessao.scalar(
        select(Usuario)
        .join(Sessao, Sessao.usuario_id == Usuario.id)
        .where(
            Usuario.id == usuario_id,
            Usuario.ativo,
            Sessao.id == sessao_id,
            Sessao.encerrada_em.is_(None),
            Sessao.expira_em > agora,
        )
    )


def travar_sessao_por_token(sessao: Session, token_hash: str) -> Sessao | None:
    return sessao.scalar(
        select(Sessao)
        .where(
            or_(
                Sessao.token_hash == token_hash,
                Sessao.token_anterior_hash == token_hash,
            )
        )
        .with_for_update()
    )


def encerrar_sessoes(
    sessao: Session, usuario_id: int, agora: datetime, exceto: int | None = None
) -> None:
    comando = update(Sessao).where(
        Sessao.usuario_id == usuario_id, Sessao.encerrada_em.is_(None)
    )
    if exceto is not None:
        comando = comando.where(Sessao.id != exceto)
    sessao.execute(comando.values(encerrada_em=agora))


def contar_tentativas(
    sessao: Session, email: str, desde: datetime, ip: str | None = None
) -> int:
    consulta = select(func.count(TentativaLogin.id)).where(
        TentativaLogin.email == email, TentativaLogin.momento > desde
    )
    if ip is not None:
        consulta = consulta.where(TentativaLogin.ip == ip)
    return sessao.scalar(consulta) or 0


def apagar_tentativas(sessao: Session, email: str, ip: str | None = None) -> None:
    comando = delete(TentativaLogin).where(TentativaLogin.email == email)
    if ip is not None:
        comando = comando.where(TentativaLogin.ip == ip)
    sessao.execute(comando)


def limpar_vencidos(
    sessao: Session, tentativas_ate: datetime, sessoes_ate: datetime
) -> None:
    sessao.execute(
        delete(TentativaLogin).where(TentativaLogin.momento < tentativas_ate)
    )
    sessao.execute(delete(Sessao).where(Sessao.expira_em < sessoes_ate))


def contar_pedidos_de_senha(sessao: Session, usuario_id: int, desde: datetime) -> int:
    return (
        sessao.scalar(
            select(func.count(TokenSenha.id)).where(
                TokenSenha.usuario_id == usuario_id,
                TokenSenha.criado_por.is_(None),
                TokenSenha.criado_em > desde,
            )
        )
        or 0
    )


def travar_token_senha(sessao: Session, token_hash: str) -> TokenSenha | None:
    return sessao.scalar(
        select(TokenSenha).where(TokenSenha.token_hash == token_hash).with_for_update()
    )


def invalidar_tokens_senha(sessao: Session, usuario_id: int, agora: datetime) -> None:
    sessao.execute(
        update(TokenSenha)
        .where(TokenSenha.usuario_id == usuario_id, TokenSenha.usado_em.is_(None))
        .values(usado_em=agora)
    )
