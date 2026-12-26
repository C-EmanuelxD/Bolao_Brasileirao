from alembic import context

# Importar os models registra as tabelas em Base.metadata.
import app.modules.auditoria.models
import app.modules.auth.models
import app.modules.bolao.models
import app.modules.homologacao.models
import app.modules.jogos.models
import app.modules.pagamentos.models
import app.modules.palpites.models
import app.modules.participantes.models
import app.modules.sincronizacao.models  # noqa: F401
from app.core.config import settings
from app.core.database import Base, criar_engine

if context.is_offline_mode():
    raise SystemExit("Migrações offline não são suportadas neste projeto")

# Os testes informam a própria URL; no uso normal, vale a do .env.
engine = criar_engine(context.config.attributes.get("url") or settings.database_url)
with engine.connect() as conexao:
    context.configure(connection=conexao, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
