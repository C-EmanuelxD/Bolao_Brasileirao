// Apoio a todas as baterias: navegador, conferências e resumo.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

// rodar.mjs dá a cada bateria o seu site e o seu back-end.
export const SITE = `http://localhost:${process.env.PORTA_SITE}`
export const API = `http://127.0.0.1:${process.env.PORTA_API}/api`
export const SAIDA = `${import.meta.dirname}/saida`

mkdirSync(SAIDA, { recursive: true })
// As capturas são gravadas pelo nome, dentro da pasta de saída.
process.chdir(SAIDA)

/** Usa o Chrome instalado no computador. */
export const nav = await chromium.launch({ channel: 'chrome' })

// Dezenas de páginas abrindo juntas, cada uma instalando o sw.js, travam com o antivírus.
// Quem testa o sw.js é a bateria "conexao".
if (!process.argv[1].endsWith('conexao.mjs')) {
  const abrir = nav.newContext.bind(nav)
  nav.newContext = (opcoes) => abrir({ serviceWorkers: 'block', ...opcoes })
}

let falhas = 0
/** Erros de script ou de console vistos em qualquer página. */
export const erros = []

export function ok(nome, passou, detalhe = '') {
  if (!passou) falhas++
  console.log(passou ? 'ok   ' : 'FALHA', nome, passou ? '' : detalhe)
}

/** Um caso que quebra conta como falha e não derruba os outros. */
export async function caso(nome, testar) {
  try {
    await testar()
  } catch (erro) {
    ok(nome, false, erro.message.split('\n').slice(0, 5).join(' | '))
  }
}

/** `alvo` é um localizador. */
export async function ve(alvo, timeout) {
  try {
    await alvo.first().waitFor({ timeout })
    return true
  } catch {
    return false
  }
}

export const botao = (pagina, nome) => pagina.getByRole('button', { name: nome, exact: true })

export const rolagemLateral = (pagina) =>
  pagina.evaluate(() => document.documentElement.scrollWidth > innerWidth)

/** Links e botões menores que 44 px de altura. */
export const toquesPequenos = (pagina) =>
  pagina.evaluate(() =>
    [...document.querySelectorAll('a,button')]
      .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44)
      .map((e) => e.textContent + (e.ariaLabel ?? '')),
  )

/** Falhas de rede são provocadas pelos testes e não contam como erro. */
export function vigiar(pagina, proibido) {
  pagina.on('pageerror', (e) => erros.push(e.message))
  pagina.on('console', (m) => {
    if (proibido?.test(m.text())) erros.push('dado sigiloso no console')
    if (m.type() === 'error' && !/status of|ERR_/.test(m.text())) erros.push(m.text())
  })
}

export async function terminar() {
  ok('console sem erros', erros.length === 0, [...new Set(erros)].join('\n'))
  await nav.close()
  console.log('falhas:', falhas)
  process.exitCode = falhas > 0 ? 1 : 0
}
