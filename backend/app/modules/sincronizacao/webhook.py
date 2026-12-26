import hashlib
import hmac

TOLERANCIA = 300  # segundos


def assinatura_valida(
    corpo: bytes, cabecalho: str | None, segredo: str, agora: float
) -> bool:
    """Confere o X-Goal-Signature: "t=<unix>,v1=<HMAC-SHA256 de t.corpo>"."""
    partes = dict(
        p.strip().split("=", 1) for p in (cabecalho or "").split(",") if "=" in p
    )
    momento, recebida = partes.get("t", ""), partes.get("v1", "")
    if not (momento.isascii() and momento.isdigit() and len(momento) <= 12):
        return False
    esperada = hmac.new(
        segredo.encode(), momento.encode() + b"." + corpo, hashlib.sha256
    )
    if not hmac.compare_digest(esperada.hexdigest().encode(), recebida.encode()):
        return False
    return abs(agora - int(momento)) <= TOLERANCIA
