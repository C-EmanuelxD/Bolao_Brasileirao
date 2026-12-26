from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

BRASILIA = ZoneInfo("America/Sao_Paulo")


def agora_utc() -> datetime:
    return datetime.now(UTC)


def limites_do_dia(momento: datetime) -> tuple[datetime, datetime]:
    """Início e fim, em Brasília, do dia em que o momento ocorre."""
    dia: date = momento.astimezone(BRASILIA).date()
    inicio = datetime.combine(dia, time.min, BRASILIA)
    return inicio, datetime.combine(dia + timedelta(days=1), time.min, BRASILIA)
