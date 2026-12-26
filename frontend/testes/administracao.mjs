// Painel, correção de placar e histórico, com o back-end de verdade. Os casos dependem da ordem.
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

async function entrar(n, w, h) {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(6000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  vigiar(p)
  await p.goto(SITE + '/entrar')
  await p.getByLabel('E-mail').fill(n === 0 ? 'admin@exemplo.com' : `p${n}@exemplo.com`)
  await p.getByLabel('Senha', { exact: true }).fill(n === 0 ? 'senha-admin-1' : 'senha-pessoa-1')
  await botao(p, 'Entrar').click()
  await p.waitForURL('**/inicio')
  return { c, p }
}

async function chamar(caminho, { metodo = 'GET', token, dados } = {}) {
  const r = await fetch(API + caminho, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: dados && JSON.stringify(dados),
  })
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const tokenDe = async (email, senha) =>
  (await chamar('/auth/login', { metodo: 'POST', dados: { email, senha } })).token_acesso
const mudarJogo = (id, dados) => chamar(`/teste/jogo/${id}`, { metodo: 'POST', dados })
const texto = async (alvo) => (await alvo.innerText()).replace(/\s+/g, ' ')

// Pessoa 1 crava 2 x 1, Pessoa 2 diz 1 x 1, Pessoa 3 diz 3 x 0.
const tokenAdmin = await tokenDe('admin@exemplo.com', 'senha-admin-1')
for (const [n, gols] of [
  [1, [2, 1]],
  [2, [1, 1]],
  [3, [3, 0]],
]) {
  const token = await tokenDe(`p${n}@exemplo.com`, 'senha-pessoa-1')
  const palpites = [1, 2, 3].map((jogo_id) => ({
    jogo_id,
    gols_mandante: gols[0],
    gols_visitante: gols[1],
    versao: 0,
  }))
  await chamar('/palpites', { metodo: 'PUT', token, dados: { palpites } })
}

const [admin, largo, pessoa] = await Promise.all([
  entrar(0, 360, 780),
  entrar(0, 1280, 900),
  entrar(1, 360, 780),
])
const motivo = (p) => p.getByLabel('Por que está mudando?')
const situacao = (p) => p.getByLabel('Situação do jogo')

await caso('painel vazio', async () => {
  const { p } = admin
  await p.goto(SITE + '/mais')
  await p.getByRole('link', { name: /Administrar o bolão.*1 item precisa de uma decisão/ }).click()
  ok('valor da inscrição pendente', await ve(p.getByText('Falta o valor da inscrição')))
  ok(
    'leva às outras telas',
    (await p
      .locator('main a')
      .filter({ hasText: /Participantes e|Corrigir placar|Regras e|Histórico de/ })
      .count()) === 4,
  )
  await p.getByText('0 de 37').waitFor()
  const tela = await texto(p.locator('main'))
  ok(
    'situação do bolão',
    /Jogos encerrados 0 de 37/.test(tela) &&
      /Jogos adiados 1, data a definir/.test(tela) &&
      /Participantes 11/.test(tela) &&
      /Pendente Valor a definir/.test(tela) &&
      /Última atualização Ainda não houve/.test(tela),
    tela,
  )
  ok('painel sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo no painel', !pq.length, pq.join())
  await pessoa.p.goto(SITE + '/admin/placar')
  ok('participante não administra', await pessoa.p.waitForURL('**/inicio').then(() => true))
})

await caso('pagamento esperando', async () => {
  const { p } = admin
  const regras = await chamar('/regras', { token: tokenAdmin })
  const editaveis = [
    ...['placar_exato', 'resultado', 'bonus_campeao', 'taxa'],
    ...['premio_primeiro', 'premio_segundo', 'premio_terceiro'],
  ]
  await chamar('/regras', {
    metodo: 'PUT',
    token: tokenAdmin,
    dados: {
      ...Object.fromEntries(editaveis.map((nome) => [nome, regras[nome]])),
      inscricao_centavos: 15000,
    },
  })
  await p.goto(SITE + '/admin')
  ok('nada esperando', await ve(p.getByText('Nada esperando você agora.')))
  await p.route('**/api/pagamentos', (r) => r.fulfill({ status: 500, json: {} }))
  await p.goto(SITE + '/admin')
  ok('sem os pagamentos, não diz que está tudo certo', await ve(botao(p, 'Tentar de novo')))
  ok('nem no resumo', (await p.getByText('Nada esperando').count()) === 0)
  await p.unroute('**/api/pagamentos')
  await botao(p, 'Tentar de novo').click()
  await p.getByText('Nada esperando você agora.').waitFor()
  const token = await tokenDe('p1@exemplo.com', 'senha-pessoa-1')
  await chamar('/inscricao/aviso', { metodo: 'POST', token })
  ok('o aviso chega sem recarregar', await ve(p.getByText('Pessoa 1 avisou que pagou')))
  ok('ainda conta como pendente', await ve(p.getByText('R$ 1.650,00')))
  await p.getByRole('link', { name: 'Ver pagamentos' }).click()
  await p.getByRole('heading', { name: 'Participantes', exact: true }).waitFor()
  await p.getByRole('link', { name: 'Voltar' }).click()
  ok('Voltar leva ao painel', await ve(p.getByRole('heading', { name: 'Administração' })))
})

await caso('jogo que ainda não chegou ao horário', async () => {
  const { p } = admin
  await p.goto(SITE + '/admin')
  await p.getByRole('link', { name: /Corrigir placar/ }).click()
  await p.getByLabel('Jogo', { exact: true }).selectOption({ label: 'Bahia x Bragantino' })
  await situacao(p).waitFor()
  ok('mostra como está', await ve(p.getByText(/^No bolão: Marcado, \d\d\/\d\d às \d\d:\d\d$/)))
  ok('nada a confirmar ainda', await ve(p.getByText('Mude o placar ou a situação para confirmar.')))
  await situacao(p).selectOption('Encerrado')
  ok(
    'o servidor explica a recusa',
    await ve(p.getByText('Este jogo ainda não chegou ao horário. Corrija a data primeiro')),
  )
  await p.getByLabel('Rodada', { exact: true }).selectOption('2')
  await p.waitForURL('**/placar?rodada=2')
  ok('outra rodada pede outro jogo', (await situacao(p).count()) === 0)
})

await caso('primeiro placar revela os palpites', async () => {
  const { p } = admin
  await mudarJogo(1, { prazo: -120 })
  await p.goto(SITE + '/admin/placar?jogo=1')
  await situacao(p).selectOption('Encerrado')
  await botao(p, 'Somar um gol a Athletico-PR').click()
  await botao(p, 'Somar um gol a Athletico-PR').click()
  await botao(p, 'Somar um gol a Atlético-MG').click()
  ok(
    'prévia feita pelo servidor',
    (await ve(p.getByText('2 pessoas mudam de pontuação.'))) &&
      (await ve(p.getByRole('row', { name: /^1º Pessoa 1 \+15 15$/ }))),
    await texto(p.locator('main')),
  )
  ok('5 primeiros e o resto', (await p.locator('tbody tr').count()) === 5)
  await botao(p, 'Ver todos (11)').click()
  ok('ver todos', (await p.locator('tbody tr').count()) === 11)
  await p.screenshot({ path: 'h-placar.png', fullPage: true })
  ok('correção sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo na correção', !pq.length, pq.join())

  await botao(p, 'Confirmar 2 x 1').click()
  ok(
    'sem motivo não envia, e o foco vai para ele',
    (await ve(p.getByText('Escreva o motivo para confirmar.'))) &&
      (await p.evaluate(() => document.activeElement.tagName)) === 'TEXTAREA' &&
      (await p.getByRole('dialog').count()) === 0,
  )
  await motivo(p).fill('A fonte caiu')
  await pessoa.p.goto(SITE + '/jogos/1')
  ok('palpites ainda ocultos', await ve(pessoa.p.getByText(/Os dos outros aparecem quando/)))
  await botao(p, 'Confirmar 2 x 1').click()
  ok('avisa que não tem volta', await ve(p.getByText(/os palpites de todos aparecem/)))
  await p.screenshot({ path: 'h-revelar.png' })
  await p.getByRole('dialog').getByRole('button', { name: 'Confirmar 2 x 1' }).click()
  ok(
    'corrigido',
    (await ve(p.getByText('Jogo corrigido e ranking recalculado.'))) &&
      (await ve(p.getByText('No bolão: 2 x 1, encerrado'))) &&
      (await motivo(p).inputValue()) === '',
  )
  ok(
    'a pessoa vê sem recarregar',
    (await ve(pessoa.p.getByText('Placar corrigido pelo administrador.'))) &&
      (await ve(pessoa.p.getByText('Pessoa 3'))),
  )
  ok(
    'participante não vê o atalho de corrigir',
    (await pessoa.p.getByText('Corrigir este jogo').count()) === 0,
  )
})

await caso('corrigir de novo, no computador', async () => {
  const { p } = largo
  await p.goto(SITE + '/jogos/1')
  await p.getByRole('link', { name: 'Corrigir este jogo' }).click()
  await botao(p, 'Tirar um gol de Athletico-PR').click()
  ok('3 pessoas mudam', await ve(p.getByText('3 pessoas mudam de pontuação.')))
  const linhas = (await p.locator('tbody tr').allInnerTexts()).map((l) => l.replace(/\s+/g, ' '))
  ok(
    'palpite, mudança e posição de cada um',
    linhas.some((l) => /1º Pessoa 2, sobe \d 1 x 1 \+15 15/.test(l)) &&
      linhas.some((l) => /Pessoa 1, cai \d 2 x 1 −15 0/.test(l)) &&
      linhas.some((l) => /Pessoa 4.*Não fez/.test(l)),
    linhas.join(' | '),
  )
  await motivo(p).fill('Gol anulado')
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'h-placar-pc.png', fullPage: true })
  // Um aviso do servidor no meio não troca o que está na tela.
  await mudarJogo(2, { prazo: -60, estado: 'ao_vivo', gols: [0, 0] })
  await p.waitForTimeout(600)
  ok('nada se perde com outro jogo mudando', await ve(botao(p, 'Confirmar 1 x 1')))
  await botao(p, 'Confirmar 1 x 1').click()
  ok(
    'já revelado: sem perguntar de novo',
    await ve(p.getByText('Jogo corrigido e ranking recalculado.')),
  )
})

await caso('divergência e desfazer', async () => {
  const { p } = admin
  await mudarJogo(1, { fonte: ['encerrado', 2, 1] })
  await p.goto(SITE + '/admin')
  ok(
    'painel mostra os dois placares',
    await ve(
      p.getByText(
        'No bolão, com a sua correção: 1 x 1, encerrado. Na fonte dos resultados: 2 x 1, encerrado.',
      ),
    ),
  )
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'h-painel.png', fullPage: true })
  await p.getByRole('link', { name: 'Conferir placar' }).click()
  ok(
    'a correção também mostra',
    await ve(p.getByText(/A fonte dos resultados diz outra coisa: 2 x 1, encerrado/)),
  )
  await botao(p, 'Desfazer a correção').click()
  const painel = p.getByRole('dialog')
  await painel.getByRole('button', { name: 'Desfazer a correção' }).click()
  ok('desfazer exige motivo', await ve(painel.getByText('Escreva o motivo.')))
  await painel.getByLabel('Por que está desfazendo?').fill('A fonte estava certa')
  await painel.getByRole('button', { name: 'Desfazer a correção' }).click()
  ok('desfeita', await ve(p.getByText(/^Correção desfeita\. O jogo volta a seguir a fonte/)))
  ok('some a opção de desfazer', (await botao(p, 'Desfazer a correção').count()) === 0)
})

await caso('adiar e cancelar', async () => {
  const { p } = admin
  await p.goto(SITE + '/admin/placar?jogo=3')
  await situacao(p).selectOption('Adiado')
  ok('sem data até alguém informar', (await p.getByLabel('Nova data').inputValue()) === '')
  await p.getByLabel('Nova data').fill('2027-03-10T21:30')
  await motivo(p).fill('Chuva')
  await botao(p, 'Marcar como adiado').click()
  ok(
    'horário de Brasília',
    await ve(p.getByText('No bolão: Adiado, 10/03 às 21:30')),
    await texto(p.locator('main')),
  )
  await mudarJogo(4, { fonte: ['cancelado'] })
  await p.goto(SITE + '/admin')
  ok('cancelamento a confirmar', await ve(p.getByText('Cruzeiro x Flamengo: foi cancelado?')))
  await p.getByRole('link', { name: 'Decidir' }).click()
  ok('já vem escolhido', (await situacao(p).inputValue()) === 'cancelado')
  await situacao(p).selectOption('Marcado')
  await motivo(p).fill('O clube confirmou o jogo')
  await botao(p, 'O jogo continua marcado').click()
  await p.getByText('Jogo corrigido e ranking recalculado.').waitFor()
  await p.goto(SITE + '/admin')
  await p.getByText('Pessoa 1 avisou que pagou').waitFor()
  ok('recusado, sai do painel', (await p.getByText('foi cancelado?').count()) === 0)
})

await caso('histórico', async () => {
  const { p } = admin
  await chamar('/participantes/5', { metodo: 'PATCH', token: tokenAdmin, dados: { ativo: false } })
  await chamar('/clubes/8/zona', {
    metodo: 'PATCH',
    token: tokenAdmin,
    dados: { zona: 'libertadores' },
  })
  await chamar('/regras/prazo-pagamento', {
    metodo: 'PUT',
    token: tokenAdmin,
    dados: { rodada: null },
  })
  await p.goto(SITE + '/admin')
  await p.getByRole('link', { name: /Histórico de alterações/ }).click()
  await p.getByRole('heading', { name: 'Histórico', exact: true }).waitFor()
  await p.locator('article').first().waitFor()
  const tela = await texto(p.locator('main'))
  ok(
    'frases com nomes, e não códigos',
    /Regras do bolão Prazo de pagamento: de rodada 15 para sem limite\./.test(tela) &&
      /Zona de Flamengo De a que vem com a tabela para Libertadores\./.test(tela) &&
      /Cadastro de Pessoa 4 Acesso ativo: de sim para não\./.test(tela) &&
      /Athletico-PR x Atlético-MG De 2 x 1, encerrado para 1 x 1, encerrado\. Motivo: Gol anulado Admin Teste, \d\d\/\d\d às/.test(
        tela,
      ) &&
      /Cruzeiro x Flamengo Continua Marcado, /.test(tela) &&
      /Correção desfeita: Athletico-PR x Atlético-MG/.test(tela) &&
      /para Adiado, 10\/03 às 21:30\. Motivo: Chuva/.test(tela),
    tela,
  )
  ok('separado por mês', (await p.locator('main h2').count()) >= 1)
  await p.screenshot({ path: 'h-historico.png', fullPage: true })
  ok('histórico sem rolagem lateral', !(await rolagemLateral(p)))
  await p.getByLabel('Mostrar').selectOption({ label: 'Correções desfeitas' })
  await p.waitForFunction(() => document.querySelectorAll('article').length === 1)
  ok('filtro', await ve(p.getByText('Motivo: A fonte estava certa')))
  await p.getByLabel('Mostrar').selectOption({ label: 'Resultado final reaberto' })
  ok('filtro vazio', await ve(p.getByText('Nada deste tipo até agora.')))

  // Mais de uma página.
  for (let i = 0; i < 52; i++) {
    await chamar('/regras/prazo-pagamento', {
      metodo: 'PUT',
      token: tokenAdmin,
      dados: { rodada: 10 + (i % 2) },
    })
  }
  await p.getByLabel('Mostrar').selectOption({ label: 'Regras' })
  await p.waitForFunction(() => document.querySelectorAll('article').length === 50)
  await botao(p, 'Ver mais').click()
  await p.waitForFunction(() => document.querySelectorAll('article').length === 54)
  ok('ver mais até o fim', (await botao(p, 'Ver mais').count()) === 0)
})

await caso('computador', async () => {
  const { p } = largo
  await p.goto(SITE + '/admin')
  await p.getByText('Últimas alterações').waitFor()
  const barra = p.getByRole('navigation', { name: 'Administração' })
  ok(
    'barra completa, com o painel marcado',
    (await barra.getByRole('link').allInnerTexts()).join() ===
      'Painel,Participantes,Corrigir placar,Regras e prêmios,Encerrar,Histórico,Voltar ao bolão' &&
      (await barra.locator('[aria-current=page]').innerText()) === 'Painel',
  )
  ok('três últimas alterações', (await p.locator('section article').count()) === 3)
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'h-painel-pc.png', fullPage: true })
  await barra.getByRole('link', { name: 'Histórico' }).click()
  await p.getByRole('columnheader', { name: 'Motivo' }).waitFor()
  await p.getByLabel('Mostrar').selectOption({ label: 'Jogos corrigidos' })
  await p.getByRole('cell', { name: 'Gol anulado' }).waitFor()
  await p.screenshot({ path: 'h-historico-pc.png' })
  ok('tabela sem rolagem lateral', !(await rolagemLateral(p)))
  await p.setViewportSize({ width: 900, height: 800 })
  ok('barra cabe em 900 px', !(await rolagemLateral(p)))
  await p.screenshot({ path: 'h-historico-900.png' })
})
await terminar()
