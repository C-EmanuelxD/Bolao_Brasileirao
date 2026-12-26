// O site sem internet e com o servidor fora do ar, com o back-end de verdade.
import {
  API,
  SITE,
  botao,
  caso,
  nav,
  ok,
  rolagemLateral,
  terminar,
  toquesPequenos,
  ve,
  vigiar,
} from './comum.mjs'

async function chamar(n, caminho, metodo = 'GET', dados) {
  const email = n === 0 ? 'admin@exemplo.com' : `p${n}@exemplo.com`
  const senha = n === 0 ? 'senha-admin-1' : 'senha-pessoa-1'
  const pedir = async (onde, opcoes) => {
    const r = await fetch(API + onde, {
      ...opcoes,
      headers: { 'content-type': 'application/json', ...opcoes.headers },
    })
    if (!r.ok) throw new Error(`${onde}: ${r.status}`)
    return r.status === 204 ? null : r.json()
  }
  const { token_acesso } = await pedir('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, senha }),
  })
  return pedir(caminho, {
    method: metodo,
    headers: { authorization: `Bearer ${token_acesso}` },
    body: dados && JSON.stringify(dados),
  })
}
const palpitesDe = async (n) =>
  Object.fromEntries(
    (await chamar(n, '/palpites?rodada=1')).jogos.map(({ jogo, palpite }) => [
      jogo.id,
      palpite && `${palpite.gols_mandante}x${palpite.gols_visitante}`,
    ]),
  )
async function ate(condicao, limite = 8000) {
  const fim = Date.now() + limite
  while (Date.now() < fim) {
    if (await condicao()) return true
    await new Promise((pronto) => setTimeout(pronto, 200))
  }
  return false
}

const guardadas = (p) => p.evaluate(() => Object.keys(localStorage).sort())

async function entrar(n, w = 360, h = 780) {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(6000)
  const p = await c.newPage()
  vigiar(p)
  await p.goto(SITE + '/entrar')
  await p.getByLabel('E-mail').fill(n === 0 ? 'admin@exemplo.com' : `p${n}@exemplo.com`)
  await p.getByLabel('Senha', { exact: true }).fill(n === 0 ? 'senha-admin-1' : 'senha-pessoa-1')
  await botao(p, 'Entrar').click()
  await p.waitForURL('**/inicio')
  // O site guardado e os dados que a pessoa não abriu ficam prontos logo depois.
  await p.evaluate(() => navigator.serviceWorker.ready)
  return { c, p }
}
const tudoPronto = (p) =>
  ate(async () => {
    const chaves = await guardadas(p)
    return ['classificacao', 'lista', 'pessoa', 'regras'].every((parte) =>
      chaves.some((chave) => chave.includes(parte)),
    )
  }, 12_000)
const aviso = (p) => p.getByText(/Sem conexão\. Última atualização às \d\d:\d\d\./)
// Com o texto do aviso em <strong>, o parágrafo inteiro é que tem a frase.
const temAviso = async (p) =>
  (await ve(p.getByText('Sem conexão.', { exact: true }))) && (await ve(aviso(p)))

await chamar(1, '/palpites', 'PUT', {
  palpites: [{ jogo_id: 1, gols_mandante: 2, gols_visitante: 1, versao: 0 }],
})

await Promise.all([
  caso('abre e consulta sem internet', async () => {
    const { c, p } = await entrar(1)
    ok('prepara as telas não abertas', await tudoPronto(p), (await guardadas(p)).join())
    ok('sem aviso com internet', (await p.getByText('Sem conexão.').count()) === 0)
    await c.setOffline(true)
    ok('avisa quando a rede cai', await temAviso(p))
    await p.reload()
    ok('abre sem internet, com o horário', await temAviso(p))
    ok('continua na conta', await ve(p.getByText('Oi, Pessoa')))
    await p.screenshot({ path: 'x-inicio.png' })
    ok('sem rolagem lateral', !(await rolagemLateral(p)))
    const pequenos = await toquesPequenos(p)
    ok('toque mínimo', !pequenos.length, pequenos.join())
    for (const [tela, alvo] of [
      ['/palpites', 'Athletico-PR'],
      ['/jogos', 'Athletico-PR'],
      ['/ranking', 'Pessoa 10'],
      ['/classificacao', 'Classificação'],
      ['/regras', 'Quanto vale cada palpite'],
    ]) {
      await p.goto(SITE + tela)
      ok(`${tela} abre direto`, (await ve(p.getByText(alvo))) && (await temAviso(p)))
    }
    await p.goto(SITE + '/palpites')
    ok('meu palpite aparece', await ve(p.getByRole('button', { name: /Athletico-PR.*2/ })))
    await p.screenshot({ path: 'x-palpites.png' })
    await p.goto(SITE + '/jogos?rodada=9')
    ok('diz o que não está guardado', await ve(p.getByText(/não está guardada neste aparelho/)))
    await c.setOffline(false)
    await p.goto(SITE + '/inicio')
    await p.getByText('Oi, Pessoa').waitFor()
    ok('o aviso some com a internet', await ate(async () => !(await aviso(p).count())))
    await c.close()
  }),

  caso('servidor fora do ar', async () => {
    const { c, p } = await entrar(2, 1280, 900)
    await tudoPronto(p)
    const falhar = (r) => r.fulfill({ status: 502, body: 'Bad gateway' })
    await c.route('**/api/**', falhar)
    await p.reload()
    ok('avisa que o servidor não respondeu', await ve(p.getByText('O servidor não respondeu.')))
    ok('mostra o que tem', await ve(p.getByText('Athletico-PR')))
    await p.screenshot({ path: 'x-servidor-pc.png' })
    await c.unroute('**/api/**', falhar)
    ok(
      'volta sozinho',
      await ate(async () => !(await p.getByText('O servidor não respondeu.').count()), 20_000),
    )
    await c.close()
  }),

  caso('servidor lento', async () => {
    const { c, p } = await entrar(3)
    await tudoPronto(p)
    await c.route('**/api/auth/renovar', async (r) => {
      await new Promise((pronto) => setTimeout(pronto, 7000))
      await r.continue().catch(() => undefined)
    })
    await p.reload()
    ok('não espera o servidor acordar', await ve(p.getByText('Oi, Pessoa'), 6000))
    ok('e se atualiza', await ate(async () => !(await p.getByText(/não respondeu/).count()), 9000))
    await c.close()
  }),

  caso('campeão sem internet', async () => {
    const { c, p } = await entrar(4)
    await p.goto(SITE + '/campeao')
    await botao(p, 'Bahia').click()
    await c.setOffline(true)
    await botao(p, 'Confirmar Bahia').click()
    ok('fica guardado', await ve(p.getByText('Seu campeão, Bahia, ainda não foi salvo')))
    ok('não diz que salvou', (await p.getByText(/^Salvo:/).count()) === 0)
    await p.waitForTimeout(200)
    await p.screenshot({ path: 'x-campeao.png' })
    await p.goto(SITE + '/inicio')
    ok('continua ao reabrir', await ve(p.getByText('Seu campeão, Bahia, ainda não foi salvo')))
    await c.setOffline(false)
    ok(
      'envia quando a internet volta',
      await ate(async () => (await chamar(4, '/palpites/campeao')).palpite?.clube.nome === 'Bahia'),
    )
    ok('o aviso some', await ate(async () => !(await p.getByText(/ainda não foi salvo/).count())))
    await c.close()
  }),
])

await caso('outro aparelho mudou o campeão', async () => {
  const { c, p } = await entrar(5)
  await p.goto(SITE + '/campeao')
  await botao(p, 'Bahia').click()
  await c.setOffline(true)
  await botao(p, 'Confirmar Bahia').click()
  await p.getByText(/ainda não foi salvo/).waitFor()
  await chamar(5, '/palpites/campeao', 'PUT', { clube_id: 8, versao: 0 })
  await c.setOffline(false)
  ok('explica o que vale', await ve(p.getByText(/Bahia não foi salvo\. Vale Flamengo/)))
  await botao(p, 'Entendi').click()
  ok('dá para trocar de novo', await ve(botao(p, 'Confirmar Bahia')))
  await p.reload()
  ok('mostra o do servidor', await ve(p.getByText('Salvo: Flamengo é o seu palpite')))
  await c.close()
})

await caso('envio com o site fechado', async () => {
  const { c, p } = await entrar(6)
  await p.goto(SITE + '/palpites')
  await p.getByText('Athletico-PR').first().waitFor()
  await p.evaluate(async () => {
    const { ready } = navigator.serviceWorker
    return (await ready).scope
  })
  const trabalho = c.serviceWorkers()[0]
  // O navegador de teste nunca dispara o envio: aqui o teste faz o papel dele.
  const conta = await chamar(6, '/auth/eu')
  const deixar = (usuarioId, gols) =>
    trabalho.evaluate(
      async ({ usuarioId, gols }) => {
        const caixa = await caches.open('bolao-pendentes')
        await caixa.put(
          '/pendentes',
          Response.json({
            usuarioId,
            palpites: [{ jogo_id: 2, gols_mandante: gols, gols_visitante: 0, versao: 0 }],
            campeao: { clube_id: 3, versao: 0 },
          }),
        )
      },
      { usuarioId, gols },
    )
  await p.goto('about:blank')
  await deixar(conta.id + 1, 9)
  await trabalho.evaluate(() => enviarPendentes())
  ok('não envia o de outra pessoa', (await palpitesDe(6))[2] === null)
  await deixar(conta.id, 4)
  await trabalho.evaluate(() => enviarPendentes())
  ok('envia o palpite', (await palpitesDe(6))[2] === '4x0')
  ok('envia o campeão', (await chamar(6, '/palpites/campeao')).palpite?.clube.nome === 'Bahia')
  ok(
    'não envia de novo',
    await trabalho.evaluate(
      async () => !(await (await caches.open('bolao-pendentes')).match('/pendentes')),
    ),
  )
  await p.goto(SITE + '/inicio')
  ok('a sessão continua', await ve(p.getByText('Oi, Pessoa')))
  await c.close()
})

await caso('combina o envio', async () => {
  const { c, p } = await entrar(7)
  await c.grantPermissions(['background-sync'], { origin: SITE }).catch(() => undefined)
  await p.goto(SITE + '/campeao')
  await botao(p, 'Bahia').click()
  await c.setOffline(true)
  await botao(p, 'Confirmar Bahia').click()
  await p.getByText(/ainda não foi salvo/).waitFor()
  const copia = () =>
    p.evaluate(async () => {
      const resposta = await (await caches.open('bolao-pendentes')).match('/pendentes')
      return resposta ? resposta.json() : null
    })
  ok(
    'deixa a cópia para o navegador',
    await ate(async () => (await copia())?.campeao?.clube_id === 3),
  )
  await c.setOffline(false)
  ok('e a apaga depois de salvar', await ate(async () => (await copia()) === null))
  await c.close()
})

await caso('sair apaga tudo do aparelho', async () => {
  const { c, p } = await entrar(8)
  await tudoPronto(p)
  await p.goto(SITE + '/mais')
  await botao(p, 'Sair').click()
  await p.waitForURL('**/entrar')
  await p.waitForTimeout(800)
  ok('nada fica guardado', (await guardadas(p)).length === 0, (await guardadas(p)).join())
  await c.close()

  const adm = await entrar(0)
  await adm.p.goto(SITE + '/admin/participantes')
  await adm.p.getByText('p1@exemplo.com').first().waitFor()
  await adm.p.goto(SITE + '/admin')
  await adm.p.waitForTimeout(900)
  const tudo = await adm.p.evaluate(() => JSON.stringify(localStorage))
  ok('e-mails dos participantes não ficam', !tudo.includes('p1@exemplo.com'))
  await adm.c.close()
})

await terminar()
