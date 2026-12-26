"""retira tres faixas de pontuacao

Ficam placar exato e resultado, além do bônus do campeão.

Revision ID: b1f0d27c94e3
Revises: 6c9d284a8dad
"""

import sqlalchemy as sa
from alembic import op

revision = "b1f0d27c94e3"
down_revision = "6c9d284a8dad"
branch_labels = None
depends_on = None

FAIXAS = ("vencedor_e_saldo", "vencedor_e_gols", "gols_de_um_time")


def upgrade() -> None:
    for faixa in FAIXAS:
        op.drop_column("regras", faixa)


def downgrade() -> None:
    for faixa in FAIXAS:
        op.add_column("regras", sa.Column(faixa, sa.Integer(), nullable=True))
