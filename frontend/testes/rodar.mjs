// Roda as baterias de testes das telas. Uso: npm run testes [nome da bateria...]
import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { build, createServer, preview } from 'vite'

const RAIZ = resolve(import.meta.dirname, '..')
const BACK_END = resolve(process.env.BACK_END ?? `${RAIZ}/../backend`)
const SAIDA = `${import.meta.dirname}/saida`
const SITE_PRONTO = `${SAIDA}/site`
const PYTHON = [`${BACK_END}/.venv/Scripts/python.exe`, `${BACK_END}/.venv/bin/python`].find(
  existsSync,
)

// Cada bateria tem um endereço próprio, e várias rodam ao mesmo tempo. "api" liga também um back-end,
// com banco vazio, com jogos ou com o campeonato no fim. Os grupos de uma bateria rodam um depois do outro.
const BATERIAS = {
  // Usa o site em desenvolvimento, porque um dos casos chama o código direto.
  login: { api: 'vazio', desenvolvimento: true },
  conta: {},
  participantes: {},
  jogos: {},
  ranking: {},
  integracao: { api: 'jogos' },
  regras: { api: 'jogos' },
  administracao: { api: 'jogos' },
  inicio: { api: 'jogos' },
  inscricao: { api: 'jogos' },
  encerramento: { api: 'final' },
  conexao: { api: 'jogos' },
  palpites: {
    api: 'jogos',
    grupos: [
      ['rodada', 'campeao', 'conexao'],
      ['computador', 'semResposta', 'conflito'],
      ['soOrganiza'],
      // Por último: fecha o prazo e começa um jogo para todos.
      ['prazo'],
    ],
  },
}

// Portas livres do site (5173), da API (8001) e do teste da Premier League (8000).
const portas = (nome) => {
  const posicao = Object.keys(BATERIAS).indexOf(nome)
  return { PORTA_SITE: 5190 + posicao, PORTA_API: 8011 + posicao }
}

function rodar(arquivo, ambiente, casos = []) {
  return new Promise((pronto) => {
    const teste = spawn(process.execPath, [`${import.meta.dirname}/${arquivo}.mjs`, ...casos], {
      env: { ...process.env, ...ambiente },
    })
    let texto = ''
    for (const canal of [teste.stdout, teste.stderr]) canal.on('data', (parte) => (texto += parte))
    teste.on('close', (codigo) => pronto({ codigo, texto }))
  })
}

async function ligarApi(nome, dados) {
  const { PORTA_API, PORTA_SITE } = portas(nome)
  if (!PYTHON) throw new Error(`Não achei o Python do back-end em ${BACK_END}`)
  const registro = createWriteStream(`${SAIDA}/${nome}-api.log`)
  const api = spawn(
    PYTHON,
    ['servidor.py', BACK_END, `${SAIDA}/${nome}.db`, PORTA_API, PORTA_SITE, dados].map(String),
    {
      cwd: import.meta.dirname,
      // Nada é gravado na pasta do back-end.
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' },
    },
  )
  api.stdout.pipe(registro)
  api.stderr.pipe(registro)
  for (let i = 0; i < 100 && api.exitCode === null; i++) {
    const resposta = await fetch(`http://127.0.0.1:${PORTA_API}/api/regras`).catch(() => null)
    if (resposta) return api
    await new Promise((pronto) => setTimeout(pronto, 300))
  }
  api.kill()
  throw new Error(`O back-end de teste não ligou. Veja saida/${nome}-api.log`)
}

function desligar(api) {
  return new Promise((pronto) => {
    if (api.exitCode !== null) return pronto()
    api.on('close', pronto)
    // No Windows, o Python do .venv abre outro processo, que também precisa parar.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', api.pid, '/t', '/f'])
    else api.kill()
  })
}

const pedidas = process.argv.slice(2)
const desconhecida = pedidas.find((nome) => !(nome in BATERIAS))
if (desconhecida) {
  console.error(`Não conheço "${desconhecida}". Use: ${Object.keys(BATERIAS).join(', ')}`)
  process.exit(2)
}

async function ligarSite(nome, desenvolvimento) {
  const ambiente = portas(nome)
  const servidor = {
    port: ambiente.PORTA_SITE,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${ambiente.PORTA_API}` },
  }
  const opcoes = { root: RAIZ, logLevel: 'silent' }
  if (!desenvolvimento) {
    return preview({ ...opcoes, build: { outDir: SITE_PRONTO }, preview: servidor })
  }
  const site = await createServer({ ...opcoes, cacheDir: `${SAIDA}/cache`, server: servidor })
  await site.listen()
  // A primeira visita prepara os arquivos e é bem mais lenta que as outras.
  await rodar('aquecer', ambiente)
  return site
}

/** Roda uma bateria e devolve o que deu errado. */
async function testar(nome) {
  const { api: dados, desenvolvimento, grupos = [[]] } = BATERIAS[nome]
  const ambiente = portas(nome)
  const problemas = []
  let passaram = 0
  let api
  let site
  try {
    if (dados) api = await ligarApi(nome, dados)
    site = await ligarSite(nome, desenvolvimento)
    for (const casos of grupos) {
      const { codigo, texto } = await rodar(nome, ambiente, casos)
      const linhas = texto.split(/\r?\n/)
      passaram += linhas.filter((linha) => linha.startsWith('ok ')).length
      if (codigo !== 0) {
        const falhas = linhas.filter((linha) => linha.startsWith('FALHA'))
        // Sem nenhuma falha registrada, o próprio teste quebrou: mostra tudo.
        problemas.push(...(falhas.length ? falhas : linhas))
      }
    }
  } catch (erro) {
    problemas.push(erro.message)
  } finally {
    await site?.close()
    if (api) await desligar(api)
  }
  console.log(`${nome}: ${passaram} passaram, ${problemas.length ? 'COM FALHAS' : 'nenhuma falha'}`)
  for (const problema of problemas) console.log(`  ${problema}`)
  return problemas
}

mkdirSync(SAIDA, { recursive: true })
await build({
  root: RAIZ,
  logLevel: 'error',
  build: { outDir: SITE_PRONTO, emptyOutDir: true },
})
// Mais que isto ao mesmo tempo sobrecarrega o computador, e páginas lentas viram falsas falhas.
const JUNTAS = 4
// As que ligam um back-end demoram mais e vão na frente.
const fila = (pedidas.length ? pedidas : Object.keys(BATERIAS)).sort(
  (a, b) => Boolean(BATERIAS[b].api) - Boolean(BATERIAS[a].api),
)
const resultados = []
// As que não ligam um back-end abrem todas as páginas de uma vez: cada uma ocupa o lugar de duas.
const peso = (nome) => (BATERIAS[nome].api ? 1 : 2)
let ocupados = 0
await new Promise((pronto) => {
  function seguir() {
    if (fila.length === 0 && ocupados === 0) pronto()
    while (fila.length > 0 && ocupados + peso(fila[0]) <= JUNTAS) {
      const nome = fila.shift()
      ocupados += peso(nome)
      void testar(nome).then((problemas) => {
        resultados.push(problemas)
        ocupados -= peso(nome)
        seguir()
      })
    }
  }
  seguir()
})
process.exit(resultados.some((problemas) => problemas.length > 0) ? 1 : 0)
