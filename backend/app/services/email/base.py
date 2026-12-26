from typing import Protocol


class FalhaEnvio(Exception):
    """O serviço de e-mail recusou ou não recebeu a mensagem."""


class ServicoEmail(Protocol):
    def enviar(self, para: str, assunto: str, texto: str) -> None: ...
