# Bolão do Brasileirão

Aplicação web para organizar um bolão do Campeonato Brasileiro entre amigos, no lugar de uma planilha. Os participantes dão palpites pelo celular, os placares chegam sozinhos e o ranking é calculado na hora.

> **Em desenvolvimento.** O back-end está quase completo. No site, ainda faltam as telas de ranking, regras, pagamentos e resultado final.

## O que o sistema faz

| Área | Back-end | Site |
|---|---|---|
| Entrada por convite, login e senha | Pronto | Pronto |
| Palpites de placar, salvos automaticamente | Pronto | Pronto |
| Palpite de campeão | Pronto | Pronto |
| Jogos e classificação do campeonato | Pronto | Pronto |
| Gestão de participantes | Pronto | Pronto |
| Ranking e pontos por rodada | Pronto | A fazer |
| Regras de pontuação configuráveis | Pronto | A fazer |
| Controle de inscrições e prêmios | Pronto | A fazer |
| Correção de resultados e histórico | Pronto | A fazer |
| Publicação do resultado final | Pronto | A fazer |

Algumas regras garantidas pelo servidor:

- O prazo do palpite usa a hora do servidor, não a do aparelho.
- O palpite dos outros só aparece quando o jogo começa.
- Pontos de jogos em andamento são provisórios até o fim da partida.
- Jogo adiado reabre o palpite e continua na rodada original.

O sistema não movimenta dinheiro: só registra quem pagou a inscrição.

## Tecnologias

- **Back-end:** Python 3.12, FastAPI, SQLAlchemy, Alembic e PostgreSQL 17
- **Front-end:** React 19, TypeScript, Vite e TanStack Query
- **Placares:** [Goal API](https://goal-api.com)
- **E-mail (opcional):** [Brevo](https://www.brevo.com)

## Como rodar

Você precisa de Python 3.12, Node 22 e Docker. Os comandos são para o PowerShell, no Windows.

### 1. Back-end

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Preencha o `.env` antes de continuar:

| Variável | Para que serve |
|---|---|
| `JWT_SEGREDO` | Assina os logins. Obrigatória para entrar no sistema |
| `API_KEY_GOAL` | Busca os jogos e os placares |
| `AGENDADOR_TOKEN` | Protege a rota de sincronização. Escolha um valor longo e aleatório |
| `GOAL_WEBHOOK_SECRET` | Opcional. Valida os avisos enviados pela Goal API |
| `BREVO_API_KEY` e `EMAIL_REMETENTE` | Opcionais. Sem elas, o administrador gera os links de senha |

Para gerar um valor aleatório:

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
```

Depois, suba o banco, crie o administrador e inicie a API:

```powershell
docker compose up -d --wait
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m scripts.criar_admin
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001
```

A API fica em http://localhost:8001, e a documentação das rotas, em http://localhost:8001/docs.

### 2. Front-end

Em outro terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

O site abre em http://localhost:5173.

### 3. Carregar os jogos

O banco começa vazio. Com a API ligada e a chave da Goal API preenchida:

```powershell
curl.exe -X POST "http://localhost:8001/api/sincronizacao/executar?forcar=true" -H "X-Agendador-Token: SEU_TOKEN"
```

Em uso normal, um agendador externo deve chamar essa rota a cada 2 minutos, sem `?forcar=true`. O servidor decide se há algo para atualizar e, quando não há, responde sem consultar o banco.

## Testes

Com o banco ligado, na pasta `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
```

Os testes usam um banco separado, `bolao_teste`. Na pasta `frontend`, use `npm run lint` e `npm run build`.

## Estrutura

```
backend/
  app/core/       configuração, banco e datas
  app/modules/    um pacote por área: jogos, palpites, ranking, pagamentos...
  app/services/   integrações com a Goal API e o Brevo
  migrations/     histórico do banco
  tests/          testes automáticos
frontend/
  src/modules/    telas, separadas por área
  src/services/   comunicação com a API
  src/shared/     componentes usados em mais de uma tela
```

O servidor deve rodar com **um único processo**, porque os avisos de atualização das telas e as respostas guardadas ficam em memória.

Não use `/health` como verificação periódica da hospedagem se o banco for gratuito e dormir sem uso, como o Neon: ela consulta o banco.

## Segurança

Chaves e senhas ficam só no arquivo `backend/.env`, que não vai para o repositório. Em produção, use HTTPS e `COOKIE_SEGURO=true`.

## Licença

[MIT](LICENSE)
