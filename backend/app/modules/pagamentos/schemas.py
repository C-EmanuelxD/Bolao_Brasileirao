from datetime import datetime

from pydantic import BaseModel

from app.modules.pagamentos.models import SituacaoPagamento


class InscricaoSaida(BaseModel):
    """O pagamento de quem pede."""

    # Nulo para quem está fora do bolão.
    situacao: SituacaoPagamento | None
    # Nulo enquanto o administrador não define.
    inscricao_centavos: int | None
    avisou_em: datetime | None
    pago_em: datetime | None
    # Nulo quando não há limite.
    pagamento_ate: datetime | None
    pode_avisar: bool


class PagamentoSaida(BaseModel):
    usuario_id: int
    nome: str
    email: str
    ativo: bool
    situacao: SituacaoPagamento
    avisou_em: datetime | None
    pago_em: datetime | None
    # O que a pessoa pagou. Nulo até a confirmação.
    valor_centavos: int | None
    pode_confirmar: bool


class PagamentosSaida(BaseModel):
    inscricao_centavos: int | None
    pagamento_ate: datetime | None
    pagos: int
    pendentes: int
    total_pago_centavos: int
    # Nulo enquanto não há valor de inscrição.
    total_pendente_centavos: int | None
    # Avisos primeiro, depois os outros pendentes e os pagos.
    pessoas: list[PagamentoSaida]


class PremioSaida(BaseModel):
    lugar: int
    percentual: int
    valor_centavos: int


class PremiosSaida(BaseModel):
    inscricao_centavos: int | None
    pagantes: int
    arrecadado_centavos: int
    taxa: int
    taxa_centavos: int
    premios: list[PremioSaida]
    # Prêmios que ninguém pode receber, com menos de três pagantes.
    sem_dono_centavos: int
