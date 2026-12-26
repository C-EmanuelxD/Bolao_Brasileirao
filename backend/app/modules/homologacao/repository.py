from collections.abc import Iterable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.modules.auth.models import Usuario
from app.modules.homologacao.models import Resultado, ResultadoLinha


def obter(sessao: Session) -> Resultado | None:
    return sessao.get(Resultado, 1, populate_existing=True)


def linhas(sessao: Session) -> list[tuple[ResultadoLinha, str]]:
    """Cada linha com o nome atual da pessoa, mesmo que a conta esteja desativada."""
    consulta = select(ResultadoLinha, Usuario.nome).join(
        Usuario, Usuario.id == ResultadoLinha.usuario_id
    )
    pares = [(linha, nome) for linha, nome in sessao.execute(consulta)]
    # A mesma ordem do ranking: o nome só arruma a lista entre empatados.
    pares.sort(key=lambda par: (par[0].posicao, par[1].casefold(), par[0].usuario_id))
    return pares


def gravar(
    sessao: Session, resultado: Resultado, linhas: Iterable[ResultadoLinha]
) -> None:
    sessao.add(resultado)
    sessao.add_all(linhas)


def apagar(sessao: Session) -> None:
    sessao.execute(delete(ResultadoLinha))
    sessao.execute(delete(Resultado))


def emails_dos_participantes(sessao: Session) -> list[str]:
    consulta = select(Usuario.email).where(Usuario.ativo, Usuario.participa)
    return list(sessao.scalars(consulta.order_by(Usuario.id)))
