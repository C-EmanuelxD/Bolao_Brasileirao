"""Guarda respostas na memória, para o banco poder dormir enquanto nada muda.

Toda gravação feita pelo ORM apaga o que ela pode ter deixado velho, então quem grava
não precisa limpar nada. Funciona em memória, portanto exige um único processo.
"""

from datetime import datetime, timedelta
from threading import Lock
from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import ORMExecuteState, Session, SessionTransaction

# Limite para perceber uma mudança feita por fora, como no painel do Neon.
VALIDADE_MAXIMA = timedelta(hours=1)
MAXIMO_DE_ITENS = 1000


class Memoria:
    def __init__(self) -> None:
        self._trava = Lock()
        self._versao = 0
        self._itens: dict[tuple, tuple[Any, datetime, datetime]] = {}

    @property
    def versao(self) -> int:
        """Leia antes de consultar o banco e devolva em `guardar`."""
        return self._versao

    def ler(self, chave: tuple, agora: datetime) -> Any | None:
        item = self._itens.get(chave)
        if item is None:
            return None
        valor, desde, ate = item
        return valor if desde <= agora < ate else None

    def guardar(
        self, chave: tuple, versao: int, valor: Any, agora: datetime, ate: datetime
    ) -> None:
        """Não guarda se algo foi gravado durante a consulta: o valor pode ser velho."""
        with self._trava:
            if versao != self._versao:
                return
            self._itens.pop(chave, None)
            if len(self._itens) >= MAXIMO_DE_ITENS:
                del self._itens[next(iter(self._itens))]  # o mais antigo
            self._itens[chave] = (valor, agora, ate)

    def esquecer(self) -> None:
        with self._trava:
            self._versao += 1
            self._itens = {}


# Quem está conectado e o que pode ver.
acessos = Memoria()
# As respostas das telas e a espera do agendador.
dados = Memoria()

DE_ACESSO = {"usuarios", "sessoes"}
# Nenhuma resposta guardada depende destas. Uma tabela nova apaga tudo, por segurança.
SEM_EFEITO = {"sessoes", "tentativas_login", "tokens_senha", "convites", "auditoria"}

_TABELAS = "tabelas_gravadas"


@event.listens_for(Session, "after_flush")
def _anotar_objetos(sessao: Session, _) -> None:
    objetos = (*sessao.new, *sessao.dirty, *sessao.deleted)
    if objetos:
        gravadas = sessao.info.setdefault(_TABELAS, set())
        gravadas.update(objeto.__tablename__ for objeto in objetos)


@event.listens_for(Session, "do_orm_execute")
def _anotar_comando(estado: ORMExecuteState) -> None:
    if estado.is_insert or estado.is_update or estado.is_delete:
        gravadas = estado.session.info.setdefault(_TABELAS, set())
        gravadas.add(estado.statement.table.name)


@event.listens_for(Session, "after_commit")
def _apagar_o_que_mudou(sessao: Session) -> None:
    gravadas = sessao.info.get(_TABELAS, set())
    if gravadas & DE_ACESSO:
        acessos.esquecer()
    if gravadas - SEM_EFEITO:
        dados.esquecer()


@event.listens_for(Session, "after_transaction_end")
def _comecar_de_novo(sessao: Session, transacao: SessionTransaction) -> None:
    if transacao.parent is None:
        sessao.info.pop(_TABELAS, None)
