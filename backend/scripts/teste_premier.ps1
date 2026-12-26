# Sobe a API com a Premier League em um banco separado (bolao_premier).
# Serve para testar webhook e placares ao vivo sem tocar nos dados do Brasileirao.
# Uso, na pasta backend:
#   powershell -ExecutionPolicy Bypass -File scripts\teste_premier.ps1
# Em outro terminal: ngrok http 8000

Set-Location (Split-Path $PSScriptRoot -Parent)
$python = '.\.venv\Scripts\python.exe'

docker compose up -d --wait
if ($LASTEXITCODE -ne 0) { throw 'Falha ao subir o banco. O Docker Desktop esta aberto?' }

$existe = docker compose exec -T banco psql -U bolao -tAc "SELECT 1 FROM pg_database WHERE datname = 'bolao_premier'"
if ($existe -ne '1') { docker compose exec -T banco createdb -U bolao bolao_premier }

# Variaveis de ambiente valem mais que o .env. O resto (chave, tokens) vem do .env.
$env:DATABASE_URL = 'postgresql+psycopg://bolao:bolao@127.0.0.1:5433/bolao_premier'
$env:GOAL_LIGA_ID = 'cmr77dvkr005nrx06lp7rvp49'
$env:TEMPORADA = '2026/2027'
$env:PYTHONUTF8 = '1'

& $python -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Falha na migracao' }

New-Item -ItemType Directory -Force logs | Out-Null
# O log fica em arquivo para analisar o teste depois.
cmd /c "$python -m uvicorn app.main:app --port 8000 >> logs\teste_premier.log 2>&1"
