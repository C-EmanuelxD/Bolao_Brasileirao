"""Envio pelo Brevo. Usa HTTPS porque a Render gratuita bloqueia SMTP."""

from functools import lru_cache

import httpx

from app.core.config import settings
from app.services.email.base import FalhaEnvio, ServicoEmail

URL = "https://api.brevo.com/v3/smtp/email"


class Brevo:
    def __init__(self, cliente: httpx.Client, chave: str, remetente: str) -> None:
        self._cliente = cliente
        self._chave = chave
        self._remetente = remetente

    def enviar(self, para: str, assunto: str, texto: str) -> None:
        try:
            resposta = self._cliente.post(
                URL,
                headers={"api-key": self._chave},
                json={
                    "sender": {
                        "name": "Bolão do Brasileirão",
                        "email": self._remetente,
                    },
                    "to": [{"email": para}],
                    "subject": assunto,
                    "textContent": texto,
                },
            )
        except httpx.HTTPError as erro:
            raise FalhaEnvio(f"Sem resposta do Brevo: {type(erro).__name__}") from erro
        if resposta.status_code not in (200, 201, 202):
            raise FalhaEnvio(
                f"Brevo respondeu {resposta.status_code}: {resposta.text[:200]}"
            )


@lru_cache
def _cliente_http() -> httpx.Client:
    return httpx.Client(timeout=10)


def obter_email() -> ServicoEmail | None:
    """None enquanto o envio não estiver configurado."""
    if not (settings.brevo_api_key and settings.email_remetente):
        return None
    return Brevo(_cliente_http(), settings.brevo_api_key, settings.email_remetente)
