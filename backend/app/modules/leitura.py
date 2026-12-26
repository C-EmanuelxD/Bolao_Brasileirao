"""Responde às rotas de leitura com o que já está na memória, sem acordar o banco."""

from collections.abc import Callable
from datetime import datetime

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.memoria import VALIDADE_MAXIMA, dados
from app.core.tempo import agora_utc
from app.modules.auth.models import Usuario
from app.modules.auth.schemas import Leitor
from app.modules.jogos import repository as jogos_repository

_VIRADA = ("proxima_virada",)


def responder[T](
    sessao: Session,
    chave: tuple,
    montar: Callable[[datetime], T],
    de: Usuario | Leitor | None = None,
) -> T:
    """Devolve a resposta guardada ou monta outra com `montar(agora)`.

    A chave leva o nome da rota e os parâmetros. Se a resposta muda de uma pessoa para
    outra, informe `de`: sem isso, uma veria os dados da outra.
    """
    agora = agora_utc()
    chave = (*chave, "de", de.id if de else None)
    resposta = dados.ler(chave, agora)
    if resposta is None:
        versao = dados.versao
        resposta = montar(agora)
        dados.guardar(chave, versao, resposta, agora, _vale_ate(sessao, agora))
    elif isinstance(resposta, BaseModel) and "agora" in type(resposta).model_fields:
        # A tela usa este campo para saber quanto falta para o prazo.
        resposta = resposta.model_copy(update={"agora": agora})
    return resposta


def _vale_ate(sessao: Session, agora: datetime) -> datetime:
    """Sem gravação, uma resposta só muda quando um jogo começa ou um prazo vence."""
    ate = dados.ler(_VIRADA, agora)
    if ate is None:
        versao = dados.versao
        limite = agora + VALIDADE_MAXIMA
        ate = min(jogos_repository.proxima_virada(sessao, agora) or limite, limite)
        dados.guardar(_VIRADA, versao, ate, agora, ate)
    return ate
