// Tela inicial, com o back-end de verdade. Os casos dependem da ordem.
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

const contaDe = (n) =>
  n === 0
    ? { email: 'admin@exemplo.com', senha: 'senha-admin-1' }
    : { email: `p${n}@exemplo.com`, senha: 'senha-pessoa-1' }

async function entrar(n, w, h) {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(6000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  vigiar(p)
  await p.goto(SITE + '/entrar')
  await p.getByLabel('E-mail').fill(contaDe(n).email)
  await p.getByLabel('Senha', { exact: true }).fill(contaDe(n).senha)
  await botao(p, 'Entrar').click()
  await p.waitForURL('**/inicio')
  return { c, p }
}

const tokens = {}
async function chamar(n, caminho, metodo = 'GET', dados) {
  const pedir = (rota, m, corpo, token) =>
    fetch(API + rota, {
      method: m,
      headers: {
        'content-type': 'application/json',
        origin: SITE,
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: corpo && JSON.stringify(corpo),
    })
  if (n !== null) {
    tokens[n] ??= (await (await pedir('/auth/login', 'POST', contaDe(n))).json()).token_acesso
  }
  const r = await pedir(caminho, metodo, dados, tokens[n])
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const mudarJogo = (id, dados) => chamar(null, `/teste/jogo/${id}`, 'POST', dados)
const palpitesDe = async (n) =>
  Object.fromEntries(
    (await chamar(n, '/palpites?rodada=1')).jogos.map(({ jogo, palpite }) => [
      jogo.id,
      palpite && `${palpite.gols_mandante}x${palpite.gols_visitante}`,
    ]),
  )
const palpitar = (n, jogo_id, a, b) =>
  chamar(n, '/palpites', 'PUT', {
    palpites: [{ jogo_id, gols_mandante: a, gols_visitante: b, versao: 0 }],
  })
const tecla = (p, numero) =>
  p
    .getByRole('group', { name: 'Teclado de gols' })
    .getByRole('button', { name: String(numero), exact: true })
    .click()
const titulo = (p, nome) => ve(p.getByRole('heading', { level: 1, name: nome }))
const texto = async (alvo) => (await alvo.innerText()).replace(/\s+/g, ' ')

const [eu, largo] = await Promise.all([entrar(1, 360, 780), entrar(2, 1280, 900)])

await caso('antes do campeonato', async () => {
  const { p } = eu
  ok(
    'próximo jogo a fechar',
    await titulo(p, /^Athletico-PR x Atlético-MG fecha (em 1h1\d|amanhã, às)/),
    await texto(p.locator('main')),
  )
  ok(
    'saudação e contagem',
    (await ve(p.getByText('Oi, Pessoa'))) &&
      (await ve(p.getByText('Rodada 1 de 38'))) &&
      (await ve(p.getByText('Faltam 7 palpites na rodada'))),
  )
  ok(
    'campeão em destaque, com valor e prazo',
    await ve(
      p.getByText(
        /^Vale 50 pontos no fim do campeonato\. Dá para escolher só até o primeiro jogo, em \d\d\/\d\d, às/,
      ),
    ),
  )
  ok(
    'sem posição, jogos ao vivo ou inscrição sem valor',
    (await p.getByText(/Acontecendo agora|por enquanto|Inscrição/).count()) === 0,
  )
  const menu = p.getByRole('navigation', { name: 'Principal' })
  ok(
    'menu final',
    (await menu.getByRole('link').allInnerTexts()).join() ===
      'Início,Palpites,Jogos,Ranking,Mais' &&
      (await menu.locator('[aria-current=page]').innerText()) === 'Início',
  )
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'i-antes.png' })
  ok('sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo', !pq.length, pq.join())
})

await caso('palpitar ali mesmo', async () => {
  const { p } = eu
  await botao(p, 'Palpitar').click()
  await tecla(p, 2)
  await p.waitForTimeout(250)
  await p.screenshot({ path: 'i-teclado.png' })
  ok(
    'teclas legíveis sobre o branco',
    await p.evaluate(() => {
      const tecla = [...document.querySelectorAll('button')].find((b) => b.innerText === '9')
      const { color, backgroundColor } = getComputedStyle(tecla)
      return color === 'rgb(18, 26, 58)' && backgroundColor === 'rgb(255, 255, 255)'
    }),
  )
  await tecla(p, 1)
  ok('passa ao próximo jogo', await titulo(p, /^Bahia x Bragantino fecha/))
  ok('diz o que salvou', await ve(p.getByText(/^Salvo: Athletico-PR 2 x 1 Atlético-MG$/)))
  ok('gravado no servidor', (await palpitesDe(1))[1] === '2x1')
  await botao(p, 'Fechar').click()
  ok(
    'fechar devolve o foco ao lugar do gol',
    (await p.evaluate(() => document.activeElement.id)) === 'gol-2-0',
  )
  ok('contagem', await ve(p.getByText('Faltam 6 palpites na rodada')))

  // Teclado físico: o foco acompanha o jogo que aparece.
  for (const numero of [1, 0, 3]) await p.keyboard.press(String(numero))
  ok('teclado físico', await titulo(p, /^Corinthians x Coritiba fecha/))
  await botao(p, 'Apagar').click()
  await botao(p, 'Apagar').click()
  ok('apagar volta', await titulo(p, /^Corinthians x Coritiba fecha/))
  for (let i = 0; i < 5; i++) {
    await tecla(p, 1)
    await tecla(p, 1)
  }
  ok('rodada completa', await titulo(p, 'Rodada 1 toda palpitada'))
  ok(
    'o foco vai para o título',
    (await p.evaluate(() => document.activeElement.tagName)) === 'H1',
    await p.evaluate(() => document.activeElement.outerHTML.slice(0, 120)),
  )
  await ve(p.getByText(/^Salvo: Mirassol/))
  const salvos = await palpitesDe(1)
  ok(
    'todos gravados',
    Object.values(salvos).join() === '2x1,1x0,1x1,1x1,1x1,1x1,1x1',
    JSON.stringify(salvos),
  )
  await p.screenshot({ path: 'i-completa.png' })
  await p.getByRole('link', { name: 'Rever palpites' }).click()
  ok('leva à rodada', await ve(p.getByText('Tudo palpitado')))
})

async function criarConta(email) {
  const { link } = await chamar(0, '/convites', 'POST', { limite_usos: 1 })
  const c = await nav.newContext({ viewport: { width: 360, height: 780 }, locale: 'pt-BR' })
  c.setDefaultTimeout(6000)
  const p = await c.newPage()
  vigiar(p)
  const { pathname, search, hash } = new URL(link)
  await p.goto(SITE + pathname + search + hash)
  await p.getByLabel('Seu nome').fill('Nina Nova')
  await p.getByLabel('E-mail').fill(email)
  await p.getByLabel('Crie uma senha').fill('senha-nova-1')
  await botao(p, 'Criar conta e entrar').click()
  return { c, p, link: SITE + pathname + search + hash }
}

await caso('conta nova escolhe o campeão', async () => {
  const { c, p, link } = await criarConta('nina@exemplo.com')
  await p.waitForURL('**/campeao')
  ok(
    'cai na escolha do campeão',
    (await titulo(p, 'Quem vai ser campeão?')) &&
      (await ve(p.getByText(/^Sua conta está pronta\./))),
  )
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'i-conta-nova.png' })
  ok('escolha sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo na escolha', !pq.length, pq.join())
  await p.getByRole('link', { name: 'Escolher depois' }).click()
  await p.waitForURL('**/inicio')
  await p.getByRole('link', { name: 'Escolher o campeão' }).click()
  await p.waitForURL('**/campeao')
  ok(
    'pelo Início, sem o texto de conta nova',
    (await p.getByText(/Sua conta está pronta|Escolher depois/).count()) === 0,
  )
  await p.getByRole('link', { name: 'Voltar' }).click()
  await p.waitForURL('**/inicio')
  ok('Voltar leva ao Início', true)
  await p.goto(link)
  await p.waitForURL('**/inicio')
  ok('quem já entrou e abre um convite vai ao Início', true)
  await c.close()
})

await caso('conta nova confirma o campeão', async () => {
  const { c, p } = await criarConta('nino@exemplo.com')
  await p.waitForURL('**/campeao')
  await botao(p, 'Flamengo').click()
  await botao(p, 'Confirmar Flamengo').click()
  await p.waitForURL('**/inicio')
  ok('vai ao Início, com o campeão salvo', await ve(p.getByText('Seu campeão: Flamengo')))
  ok('o destaque some', (await p.getByText('Quem vai ser campeão?').count()) === 0)
  await c.close()
})

await caso('sem conexão', async () => {
  const { c, p } = await entrar(3, 360, 780)
  await p.route('**/api/palpites', (r) =>
    r.request().method() === 'PUT' ? r.abort() : r.continue(),
  )
  await botao(p, 'Palpitar').click()
  await tecla(p, 3)
  await tecla(p, 0)
  ok(
    'não diz que salvou',
    (await ve(p.getByText('Não salvo: Athletico-PR 3 x 0 Atlético-MG'))) &&
      (await ve(p.getByText('1 palpite não foi salvo'))),
  )
  await p.unroute('**/api/palpites')
  await botao(p, 'Fechar').click()
  await botao(p, 'Salvar agora').click()
  ok('salva depois', await ve(p.getByText(/^1 palpite salvo às/)))
  ok('gravado depois', (await palpitesDe(3))[1] === '3x0')
  await c.close()
})

await caso('computador', async () => {
  const { p } = largo
  ok(
    'título e quem fecha primeiro',
    (await titulo(p, 'Faltam 7 palpites para fechar a rodada')) &&
      (await ve(p.getByText(/^Athletico-PR x Atlético-MG fecha primeiro: (hoje|amanhã), às/))),
  )
  ok('três jogos', (await p.locator('[id^=palpite-]').count()) === 3)
  ok('com o dia', /^(Hoje|Amanhã), \d\d:\d\d/.test(await p.locator('#palpite-1').innerText()))
  await p.screenshot({ path: 'i-pc-antes.png' })
  await p.locator('#gol-1-0').click()
  await p.keyboard.type('112200', { delay: 15 })
  ok('linhas preenchidas continuam', await titulo(p, 'Faltam 4 palpites para fechar a rodada'))
  ok(
    'as três salvas',
    await p
      .waitForFunction(
        () =>
          [...document.querySelectorAll('[id^=palpite-]')].filter((l) => /Salvo/.test(l.innerText))
            .length === 3,
      )
      .then(() => true),
  )
  const salvos = await palpitesDe(2)
  ok('sem trocar os campos', [salvos[1], salvos[2], salvos[3]].join() === '1x1,2x2,0x0')
  await p.setViewportSize({ width: 900, height: 800 })
  await p.waitForTimeout(200)
  ok('cabe em 900 px', !(await rolagemLateral(p)))
  await p.screenshot({ path: 'i-pc-900.png' })
  await p.setViewportSize({ width: 1280, height: 900 })
})

await caso('inscrição', async () => {
  const { p } = eu
  await p.goto(SITE + '/inicio')
  const regras = await chamar(0, '/regras')
  const nomes = [
    ...['placar_exato', 'resultado', 'bonus_campeao', 'taxa'],
    ...['premio_primeiro', 'premio_segundo', 'premio_terceiro'],
  ]
  await chamar(0, '/regras', 'PUT', {
    ...Object.fromEntries(nomes.map((nome) => [nome, regras[nome]])),
    inscricao_centavos: 15000,
  })
  ok('aparece sem recarregar', await ve(p.getByText('Inscrição pendente')))
  await botao(p, 'Já paguei').click()
  ok('avisar não é pagar', await ve(p.getByText(/a inscrição continua pendente/)))
  await chamar(0, '/pagamentos/2/confirmar', 'POST').catch(async () => {
    const { pessoas } = await chamar(0, '/pagamentos')
    throw new Error(JSON.stringify(pessoas[0]))
  })
  await p.getByText('Aguardando confirmação').waitFor({ state: 'detached' })
  ok('pago, sai do Início', true)
})

await caso('jogos ao vivo', async () => {
  const { p } = eu
  await chamar(1, '/palpites/campeao', 'PUT', { clube_id: 8, versao: 0 })
  await palpitar(4, 1, 0, 2)
  await mudarJogo(1, { prazo: -600, estado: 'ao_vivo', gols: [2, 1] })
  ok('aparece sem recarregar', await ve(p.getByRole('heading', { name: 'Acontecendo agora' })))
  ok(
    'palpite e ponto provisório',
    (await ve(p.getByText('Palpite 2 x 1'))) &&
      (await ve(p.getByRole('img', { name: '15 pontos provisórios' }).first())),
  )
  const posicao = p.getByRole('link', { name: /pontos, por enquanto/ })
  await posicao.waitFor()
  ok(
    'minha posição, com o provisório à parte',
    /^1º 15 pontos, por enquanto 0 definitivos \+15 Você está na frente$/.test(
      await texto(posicao),
    ),
    await texto(posicao),
  )
  ok('campeão fechado', await ve(p.getByText('Seu campeão: Flamengo')))
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'i-ao-vivo.png', fullPage: true })
  ok('sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo', !pq.length, pq.join())
  await mudarJogo(1, { estado: 'ao_vivo', gols: [3, 0] })
  ok(
    'gol muda tudo sem recarregar',
    await ve(p.getByText(/^Faltam 10 para alcançar Pessoa 3, em 1º$/)),
    await texto(p.locator('main')),
  )
})

await caso('ao vivo, no computador', async () => {
  const { p } = largo
  ok(
    'posição no título',
    await ve(p.getByRole('heading', { name: /^Você está em \dº, por enquanto$/ })),
  )
  ok(
    'seis pessoas, comigo',
    (await p.locator('tbody tr').count()) === 6 && (await ve(p.getByText('Pessoa 2 (você)'))),
  )
  ok('o jogo que começou sai da lista', (await p.locator('#palpite-1').count()) === 0)
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'i-pc-ao-vivo.png', fullPage: true })
  ok('sem rolagem lateral', !(await rolagemLateral(p)))
})

await caso('só organiza', async () => {
  await chamar(0, '/participantes/1', 'PATCH', { participa: false })
  const { c, p } = await entrar(0, 360, 780)
  ok('sem palpite para fazer', await ve(p.getByText(/Você organiza o bolão, sem palpitar/)))
  ok(
    'vê os jogos e o ranking',
    (await ve(p.getByRole('heading', { name: 'Acontecendo agora' }))) &&
      (await ve(p.getByRole('heading', { name: 'Ranking' }))) &&
      (await botao(p, 'Palpitar').count()) === 0,
  )
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'i-organiza.png' })
  await c.close()
})

await caso('conta nova depois do primeiro jogo', async () => {
  const { c, p } = await criarConta('tarde@exemplo.com')
  await p.waitForURL('**/inicio')
  ok(
    'vai direto ao Início, sem oferecer o campeão',
    (await titulo(p, /fecha/)) && (await p.getByText('Quem vai ser campeão?').count()) === 0,
  )
  await c.close()
})

await caso('rodada sem jogos abertos', async () => {
  const { p } = eu
  for (let id = 2; id <= 7; id++)
    await mudarJogo(id, { prazo: -600, estado: 'ao_vivo', gols: [0, 0] })
  ok('rodada em andamento', await titulo(p, 'Rodada 1 em andamento'))
  await p.getByRole('link', { name: 'Adiantar a rodada 2' }).click()
  await p.waitForURL('**/palpites?rodada=2')
  ok('leva à próxima', true)
})
await terminar()
