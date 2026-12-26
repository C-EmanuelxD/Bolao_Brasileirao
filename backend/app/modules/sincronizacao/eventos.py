"""Avisa as telas abertas de que há jogos novos para buscar (SSE).

Funciona em memória, portanto exige um único processo do servidor.
"""

import asyncio
import json
from collections.abc import AsyncIterator

LIMITE_CONEXOES = 200
INTERVALO_PING = 15  # segundos; evita que proxies fechem a conexão parada

Mensagem = dict[str, object]


class Eventos:
    def __init__(self) -> None:
        self._filas: dict[asyncio.Queue[Mensagem], asyncio.AbstractEventLoop] = {}

    @property
    def lotado(self) -> bool:
        return len(self._filas) >= LIMITE_CONEXOES

    def publicar(self, mensagem: Mensagem) -> None:
        """Pode ser chamado de qualquer thread."""
        for fila, loop in list(self._filas.items()):
            try:
                loop.call_soon_threadsafe(self._entregar, fila, mensagem)
            except RuntimeError:  # o loop dessa conexão já foi encerrado
                self._filas.pop(fila, None)

    @staticmethod
    def _entregar(fila: asyncio.Queue[Mensagem], mensagem: Mensagem) -> None:
        if not fila.full():
            fila.put_nowait(mensagem)

    async def assinar(self) -> AsyncIterator[str]:
        fila: asyncio.Queue[Mensagem] = asyncio.Queue(maxsize=50)
        self._filas[fila] = asyncio.get_running_loop()
        try:
            yield ": conectado\n\n"
            while True:
                try:
                    mensagem = await asyncio.wait_for(fila.get(), INTERVALO_PING)
                    yield f"data: {json.dumps(mensagem)}\n\n"
                except TimeoutError:
                    yield ": ping\n\n"
        finally:
            self._filas.pop(fila, None)


eventos = Eventos()
