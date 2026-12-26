from collections.abc import Iterable

from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.modules.auth.models import Usuario
from app.modules.jogos.models import Classificacao, Jogo
from app.modules.palpites.models import Palpite, PalpiteCampeao
from app.modules.ranking.calculo import JogoCalculo, PalpiteCalculo


def nomes_dos_participantes(sessao: Session) -> dict[int, str]:
    """Ativos e quem saiu depois de palpitar, sem quem está fora do bolão."""
    palpitou = or_(
        exists().where(Palpite.usuario_id == Usuario.id),
        exists().where(PalpiteCampeao.usuario_id == Usuario.id),
    )
    consulta = select(Usuario.id, Usuario.nome).where(
        Usuario.participa, or_(Usuario.ativo, palpitou)
    )
    return {usuario_id: nome for usuario_id, nome in sessao.execute(consulta)}


def jogos(sessao: Session) -> dict[int, JogoCalculo]:
    consulta = select(
        Jogo.id, Jogo.rodada, Jogo.estado, Jogo.gols_mandante, Jogo.gols_visitante
    )
    return {linha.id: JogoCalculo(*linha) for linha in sessao.execute(consulta)}


def palpites(sessao: Session, jogos: Iterable[int]) -> list[PalpiteCalculo]:
    consulta = select(
        Palpite.usuario_id,
        Palpite.jogo_id,
        Palpite.gols_mandante,
        Palpite.gols_visitante,
    ).where(Palpite.jogo_id.in_(list(jogos)))
    return [PalpiteCalculo(*linha) for linha in sessao.execute(consulta)]


def versao_dos_palpites(sessao: Session) -> tuple:
    """Muda sempre que alguém palpita, altera um palpite ou é excluído."""
    consulta = select(
        func.count(),
        func.max(Palpite.id),
        func.sum(Palpite.versao),
        func.max(Palpite.atualizado_em),
    )
    return tuple(sessao.execute(consulta).one())


def quem_escolheu(sessao: Session, clube_id: int) -> frozenset[int]:
    consulta = select(PalpiteCampeao.usuario_id).where(
        PalpiteCampeao.clube_id == clube_id
    )
    return frozenset(sessao.scalars(consulta))


def lider_do_campeonato(sessao: Session) -> int | None:
    return sessao.scalar(
        select(Classificacao.clube_id).where(Classificacao.posicao == 1).limit(1)
    )
