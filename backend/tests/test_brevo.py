import json

import httpx
import pytest

from app.core.config import settings
from app.services.email.base import FalhaEnvio
from app.services.email.brevo import Brevo, obter_email


def brevo(responder) -> Brevo:
    cliente = httpx.Client(transport=httpx.MockTransport(responder))
    return Brevo(cliente, "chave-secreta", "bolao@example.com")


def test_envia():
    pedidos = []

    def responder(pedido):
        pedidos.append(pedido)
        return httpx.Response(201, json={"messageId": "1"})

    brevo(responder).enviar("ana@example.com", "Olá", "Texto")
    [pedido] = pedidos
    corpo = json.loads(pedido.content)
    assert pedido.headers["api-key"] == "chave-secreta"
    assert corpo["to"] == [{"email": "ana@example.com"}]
    assert (corpo["subject"], corpo["textContent"]) == ("Olá", "Texto")


def test_recusa_e_falta_de_rede_viram_falha_de_envio():
    def sem_rede(pedido):
        raise httpx.ConnectError("sem rede")

    for responder in (
        sem_rede,
        lambda p: httpx.Response(401, json={"code": "unauthorized"}),
    ):
        with pytest.raises(FalhaEnvio) as erro:
            brevo(responder).enviar("ana@example.com", "Olá", "Texto")
        assert "chave-secreta" not in str(erro.value)


def test_sem_chave_o_servico_fica_desligado(monkeypatch):
    monkeypatch.setattr(settings, "brevo_api_key", "")
    assert obter_email() is None
