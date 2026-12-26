from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.services.resultados.base import EstadoJogo, Zona

TipoEstado = Enum(
    EstadoJogo,
    native_enum=False,
    length=20,
    values_callable=lambda estados: [e.value for e in estados],
)
TipoZona = Enum(
    Zona,
    native_enum=False,
    length=20,
    values_callable=lambda zonas: [z.value for z in zonas],
)
DataHora = DateTime(timezone=True)


class Clube(Base):
    __tablename__ = "clubes"

    id: Mapped[int] = mapped_column(primary_key=True)
    externo_id: Mapped[str] = mapped_column(String(64), unique=True)
    nome: Mapped[str] = mapped_column(String(120))
    escudo: Mapped[str | None] = mapped_column(String(500))
    # Definida pelo administrador. None segue a zona informada pelo fornecedor.
    zona_corrigida: Mapped[Zona | None] = mapped_column(TipoZona)


class Jogo(Base):
    __tablename__ = "jogos"

    id: Mapped[int] = mapped_column(primary_key=True)
    externo_id: Mapped[str] = mapped_column(String(64), unique=True)
    rodada: Mapped[int] = mapped_column(index=True)
    mandante_id: Mapped[int] = mapped_column(ForeignKey("clubes.id"))
    visitante_id: Mapped[int] = mapped_column(ForeignKey("clubes.id"))
    # None significa "data a definir".
    inicio: Mapped[datetime | None] = mapped_column(DataHora, index=True)
    # Data que deixou de valer num adiamento. A API pode continuar devolvendo-a.
    data_anulada: Mapped[datetime | None] = mapped_column(DataHora)
    # Até quando se pode palpitar. None: data a definir, palpite aberto.
    # Difere de inicio quando o jogo atrasa no mesmo dia (RN15).
    prazo_palpite: Mapped[datetime | None] = mapped_column(DataHora)
    # Primeira vez que o jogo foi visto em andamento. Nunca volta a None (RN16).
    comecou_em: Mapped[datetime | None] = mapped_column(DataHora)
    estado: Mapped[EstadoJogo] = mapped_column(TipoEstado)
    periodo: Mapped[str | None] = mapped_column(String(30))
    minuto: Mapped[str | None] = mapped_column(String(30))
    gols_mandante: Mapped[int | None]
    gols_visitante: Mapped[int | None]
    estadio: Mapped[str | None] = mapped_column(String(200))
    foi_adiado: Mapped[bool] = mapped_column(default=False)
    cancelamento_pendente: Mapped[bool] = mapped_column(default=False)
    atualizado_em: Mapped[datetime] = mapped_column(DataHora)
    # Data do dado no fornecedor, para descartar respostas atrasadas.
    fonte_atualizada_em: Mapped[datetime | None] = mapped_column(DataHora)
    # O que o fornecedor informou por último, mesmo se o administrador corrigiu.
    fonte_estado: Mapped[EstadoJogo | None] = mapped_column(TipoEstado)
    fonte_inicio: Mapped[datetime | None] = mapped_column(DataHora)
    fonte_gols_mandante: Mapped[int | None]
    fonte_gols_visitante: Mapped[int | None]
    # Preenchido enquanto vale a correção do administrador, e não o fornecedor.
    corrigido_em: Mapped[datetime | None] = mapped_column(DataHora)

    mandante: Mapped[Clube] = relationship(foreign_keys=mandante_id, lazy="joined")
    visitante: Mapped[Clube] = relationship(foreign_keys=visitante_id, lazy="joined")
    historico: Mapped[list["JogoHistorico"]] = relationship(order_by="JogoHistorico.id")


class JogoHistorico(Base):
    __tablename__ = "jogo_historico"

    id: Mapped[int] = mapped_column(primary_key=True)
    jogo_id: Mapped[int] = mapped_column(ForeignKey("jogos.id"), index=True)
    inicio_anterior: Mapped[datetime | None] = mapped_column(DataHora)
    inicio_novo: Mapped[datetime | None] = mapped_column(DataHora)
    estado_anterior: Mapped[EstadoJogo] = mapped_column(TipoEstado)
    estado_novo: Mapped[EstadoJogo] = mapped_column(TipoEstado)
    registrado_em: Mapped[datetime] = mapped_column(DataHora)


class Classificacao(Base):
    __tablename__ = "classificacao"

    clube_id: Mapped[int] = mapped_column(ForeignKey("clubes.id"), primary_key=True)
    posicao: Mapped[int]
    pontos: Mapped[int]
    jogos: Mapped[int]
    vitorias: Mapped[int]
    empates: Mapped[int]
    derrotas: Mapped[int]
    gols_pro: Mapped[int]
    gols_contra: Mapped[int]
    zona: Mapped[Zona] = mapped_column(TipoZona, server_default=Zona.NENHUMA)
    atualizado_em: Mapped[datetime] = mapped_column(DataHora)

    clube: Mapped[Clube] = relationship(lazy="joined")
