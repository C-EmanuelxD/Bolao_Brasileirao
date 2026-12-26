from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.bolao.pontuacao import Faixa


class Regras(Base):
    """Uma linha só. Enquanto ela não existe, vale o padrão do service."""

    __tablename__ = "regras"
    __table_args__ = (
        CheckConstraint("id = 1", name="linha_unica"),
        CheckConstraint(
            "premio_primeiro + premio_segundo + premio_terceiro = 100", name="rateio"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    # Pontos de cada faixa, com os nomes de Faixa. None é faixa desligada.
    placar_exato: Mapped[int | None]
    vencedor_e_saldo: Mapped[int | None]
    vencedor_e_gols: Mapped[int | None]
    resultado: Mapped[int | None]
    gols_de_um_time: Mapped[int | None]
    # None é bônus desligado.
    bonus_campeao: Mapped[int | None]
    # None é "ainda não definida".
    inscricao_centavos: Mapped[int | None]
    # Percentuais inteiros. Os três prêmios somam 100, já descontada a taxa.
    premio_primeiro: Mapped[int]
    premio_segundo: Mapped[int]
    premio_terceiro: Mapped[int]
    taxa: Mapped[int]
    # O pagamento vai até o primeiro jogo desta rodada. None é "sem limite".
    rodada_limite_pagamento: Mapped[int | None] = mapped_column(server_default="15")
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    @property
    def faixas(self) -> dict[Faixa, int | None]:
        return {faixa: getattr(self, faixa.value) for faixa in Faixa}

    @property
    def rateio(self) -> tuple[int, int, int]:
        return self.premio_primeiro, self.premio_segundo, self.premio_terceiro
