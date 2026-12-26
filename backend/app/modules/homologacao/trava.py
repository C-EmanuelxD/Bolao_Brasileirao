"""Trava das alterações que mudam o resultado do bolão.

Fica separada do service para jogos, regras e pagamentos usarem sem importação circular.
"""

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.modules.homologacao.models import Resultado

CHAVE_TRAVA = 20270128


def travar(sessao: Session) -> None:
    """Placares, regras e pagamentos mudam um de cada vez. Vale até o fim da transação."""
    sessao.execute(select(func.pg_advisory_xact_lock(CHAVE_TRAVA)))


def homologado(sessao: Session) -> bool:
    return bool(sessao.scalar(select(exists().where(Resultado.id == 1))))


def exigir_aberto(sessao: Session) -> None:
    if homologado(sessao):
        raise ErroApi(
            409, "O resultado final já foi publicado. Só o administrador pode reabrir"
        )


def travar_aberto(sessao: Session) -> None:
    """Para quem vai mudar algo que afeta o resultado. Chame antes de ler os dados."""
    travar(sessao)
    exigir_aberto(sessao)
