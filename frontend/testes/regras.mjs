// Regras e prêmios, com o back-end de verdade. Os casos dependem da ordem: o último trava as regras.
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
const texto = async (alvo) => (await alvo.innerText()).replace(/\s+/g, ' ')

const [pessoa, admin, largo] = await Promise.all([
  entrar(1, 360, 780),
  entrar(0, 360, 780),
  entrar(0, 1280, 900),
])
const campo = (nome) => admin.p.getByLabel(nome, { exact: true })
const marcar = (nome) => admin.p.getByRole('checkbox', { name: nome })
/** Linha da simulação, pelo palpite e pelo placar. */
const exemplo = async (palpite, placar) => {
  const linhas = await admin.p.locator('tbody tr').allInnerTexts()
  return linhas
    .map((linha) => linha.replace(/\s+/g, ' ').trim())
    .find((linha) => linha.startsWith(`${palpite} ${placar} `))
}
const esperarSimulacao = async (padrao) => {
  try {
    await admin.p
      .locator('table[aria-busy=false] tbody tr')
      .filter({ hasText: padrao })
      .first()
      .waitFor()
    return true
  } catch {
    return false
  }
}

await caso('regras do participante', async () => {
  const { p } = pessoa
  await p.goto(SITE + '/mais')
  await p.getByRole('link', { name: /Regras e prêmios.*Pontos, prazos e prêmios/ }).click()
  await p.getByText('Acertou quem venceu').waitFor()
  const tela = await texto(p.locator('main'))
  ok(
    'só as faixas ligadas, com os pontos do servidor',
    /Acertou o placar Os dois números iguais 15/.test(tela) &&
      /daria empate 5/.test(tela) &&
      /Errou o resultado Ou não palpitou 0/.test(tela) &&
      /campeonato 50/.test(tela) &&
      !/saldo/.test(tela),
    tela,
  )
  ok(
    'as três placas',
    (await ve(p.getByRole('img', { name: '15 pontos definitivos' }))) &&
      (await ve(p.getByRole('img', { name: '15 pontos provisórios' }))) &&
      (await ve(p.getByText('até 15'))),
  )
  ok('prazo do campeão', /Campeão brasileiro Até o 1º jogo, em \d\d\/\d\d/.test(tela))
  ok(
    'sem valor de inscrição, sem inventar prêmio',
    /1º lugar 60%/.test(tela) &&
      /O valor da inscrição ainda não foi definido/.test(tela) &&
      !/R\$/.test(tela),
  )
  ok('menu Mais marcado', await ve(p.locator('nav a[aria-current=page]', { hasText: 'Mais' })))
  ok('regras sem rolagem lateral', !(await rolagemLateral(p)))
  const pq = await toquesPequenos(p)
  ok('toque mínimo nas regras', !pq.length, pq.join())
  await p.screenshot({ path: 'g-regras.png', fullPage: true })
  await p.goto(SITE + '/admin/regras')
  ok('participante não configura', await p.waitForURL('**/inicio').then(() => true))
})

await caso('avisos ao digitar', async () => {
  const { p } = admin
  await p.goto(SITE + '/mais')
  await p.getByRole('link', { name: /Administrar o bolão/ }).click()
  await p.getByRole('link', { name: /Regras e prêmios/ }).click()
  ok('diz até quando muda', await ve(p.getByText(/^Dá para mudar até \d\d\/\d\d, quando começa/)))
  ok(
    'abre com o que vale hoje',
    (await campo('Pontos de Placar exato').inputValue()) === '15' &&
      (await campo('Pontos de Só o resultado').inputValue()) === '5' &&
      (await p.getByRole('checkbox').count()) === 3,
  )
  ok(
    'simula as regras de hoje',
    (await esperarSimulacao('Placar exato')) &&
      /Só o resultado 5$/.test(await exemplo('3 x 0', '2 x 1')),
  )
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'g-admin.png', fullPage: true })
  ok('configurar sem rolagem lateral', !(await rolagemLateral(p)))

  await campo('Pontos de Só o resultado').fill('7')
  ok('a simulação acompanha', await esperarSimulacao(/Só o resultado\s*7/))

  await campo('Pontos de Só o resultado').fill('20')
  ok(
    'não pode valer mais que a anterior',
    await ve(p.getByText('Não pode valer mais que “Placar exato”, que vale 15.')),
  )
  ok('sem simular conta errada', await ve(p.getByText('Os exemplos aparecem quando')))
  await campo('1º lugar').fill('70')
  ok(
    'prêmios fora de 100%',
    await ve(p.getByText('Os prêmios somam 110%. Ajuste para somar 100%.')),
  )
  await botao(p, 'Salvar regras').click()
  ok(
    'o foco vai para o primeiro erro',
    (await p.evaluate(() => document.activeElement.ariaLabel)) === 'Pontos de Só o resultado',
  )
  await p.screenshot({ path: 'g-erros.png', fullPage: true })
  await campo('Pontos de Só o resultado').fill('7')
  await botao(p, 'Salvar regras').click()
  ok(
    'só a soma errada: o foco vai para ela',
    await p.evaluate(() => /somam 110%/.test(document.activeElement.textContent)),
  )
  await campo('1º lugar').fill('60')
  await campo('Inscrição').fill('15x0,5')
  ok('só números no campo', (await campo('Inscrição').inputValue()) === '150,5')
  await campo('Inscrição').fill('1,5,0')
  ok('valor que não se entende', await ve(p.getByText('Digite um valor de até 100.000 reais')))
  await campo('Inscrição').fill('150,50')
  await marcar('Placar exato').uncheck()
  await marcar('Só o resultado').uncheck()
  ok('pelo menos uma faixa', await ve(p.getByText('Ligue pelo menos uma forma de pontuar.')))
  await marcar('Placar exato').check()
  await marcar('Só o resultado').check()
  ok(
    'religar devolve os pontos',
    (await campo('Pontos de Placar exato').inputValue()) === '15' &&
      (await campo('Pontos de Só o resultado').inputValue()) === '7',
  )
  const pq = await toquesPequenos(p)
  ok('toque mínimo ao configurar', !pq.length, pq.join())
})

await caso('salvar vale para todos', async () => {
  const { p } = admin
  await pessoa.p.goto(SITE + '/regras')
  await pessoa.p.getByText('Acertou quem venceu').waitFor()
  await botao(p, 'Salvar regras').click()
  ok('salvou', await ve(p.getByText('Regras salvas. Já valem para todos.')))
  ok(
    'a pessoa vê na hora, sem recarregar',
    (await ve(pessoa.p.locator('main').getByText(/^7\s*pontos$/))) &&
      (await ve(pessoa.p.getByText(/A inscrição custa R\$\s150,50\./))) &&
      (await ve(pessoa.p.getByText(/^Última mudança às \d\d:\d\d\.$/))),
  )
  await pessoa.p.screenshot({ path: 'g-regras-3.png', fullPage: true })
  await pessoa.p.goto(SITE + '/mais')
  ok('Mais avisa que mudou', await ve(pessoa.p.getByText(/Mudaram às \d\d:\d\d$/)))
  await botao(p, 'Salvar regras').click()
  ok('salvar de novo não faz nada', await ve(p.getByText('Nada mudou. As regras já são estas.')))
  await campo('Inscrição').fill('150')
  await botao(p, 'Salvar regras').click()
  await p.getByText('Regras salvas. Já valem para todos.').waitFor()
  await botao(p, 'Desfazer').click()
  ok(
    'desfazer',
    (await ve(p.getByText('As regras voltaram a ser as de antes.'))) &&
      (await campo('Inscrição').inputValue()) === '150,50',
  )
})

await caso('desligar e religar uma pontuação', async () => {
  const { p } = admin
  await marcar('Só o resultado').uncheck()
  await botao(p, 'Salvar regras').click()
  await p.getByText('Regras salvas. Já valem para todos.').waitFor()
  await pessoa.p.goto(SITE + '/regras')
  ok(
    'desligada some para todos',
    (await ve(pessoa.p.getByText('Errou o placar'))) &&
      (await pessoa.p.getByText('Acertou quem venceu').count()) === 0,
  )
  await marcar('Só o resultado').check()
  ok(
    'religar sugere um valor',
    (await campo('Pontos de Só o resultado').inputValue()) === '7',
    await campo('Pontos de Só o resultado').inputValue(),
  )
  await botao(p, 'Salvar regras').click()
  ok('volta para todos', await ve(pessoa.p.getByText('Acertou quem venceu')))
})

await caso('dois administradores', async () => {
  await largo.p.goto(SITE + '/admin/regras')
  await largo.p.getByLabel('Taxa do administrador').fill('10')
  await campo('Inscrição').fill('200')
  await botao(admin.p, 'Salvar regras').click()
  await admin.p.getByText('Regras salvas. Já valem para todos.').waitFor()
  await largo.p.waitForFunction(() =>
    [...document.querySelectorAll('input')].some((e) => e.value === '200'),
  )
  ok(
    'o que o outro salvou aparece, e o que eu digitei fica',
    (await largo.p.getByLabel('Taxa do administrador').inputValue()) === '10',
  )
  await botao(largo.p, 'Salvar regras').click()
  await largo.p.getByText('Regras salvas. Já valem para todos.').waitFor()
  ok('nenhuma mudança se perde', (await largo.p.getByLabel('Inscrição').inputValue()) === '200')
})

await caso('prazo de pagamento', async () => {
  const { p } = largo
  const rodada = p.getByLabel('Pagar até o início de')
  ok(
    'começa na rodada 15, sem data',
    await ve(p.getByText('Hoje vale a rodada 15, que ainda não tem data.')),
  )
  await rodada.selectOption({ label: 'Rodada 2' })
  await botao(p, 'Salvar prazo').click()
  ok(
    'mostra a data da rodada',
    (await ve(p.getByText('Prazo de pagamento salvo.'))) &&
      (await ve(p.getByText(/^Hoje vale a rodada 2: \d\d\/\d\d, às \d\d:\d\d\.$/))),
  )
  await p.waitForTimeout(500)
  await p.screenshot({ path: 'g-admin-pc.png', fullPage: true })
  ok('computador sem rolagem lateral', !(await rolagemLateral(p)))
  await p.goto(SITE + '/regras')
  await p.getByRole('heading', { name: 'Prêmios', exact: true }).waitFor()
  const menu = await p.locator('nav a:visible').allInnerTexts()
  ok(
    'no computador, Regras no lugar de Mais',
    menu.includes('Regras') && !menu.includes('Mais'),
    menu.join(),
  )
  ok('prazo nas regras de todos', await ve(p.getByText(/^Até \d\d\/\d\d, às \d\d:\d\d$/)))
})

await caso('inscrição com pagamento confirmado', async () => {
  const { p } = largo
  await p.goto(SITE + '/admin/participantes')
  await botao(p, 'Confirmar pagamento: Pessoa 2').click()
  await botao(p, 'Confirmar pagamento').click()
  await p.getByText('Pagamento confirmado: Pessoa 2').waitFor()
  await p.goto(SITE + '/regras')
  ok(
    'prêmios sem a taxa',
    (await ve(p.getByText(/^R\$\s108,00$/))) &&
      (await ve(p.getByText(/Calculado sobre R\$\s200,00 já pagos, menos 10% de taxa/))),
  )
  await p.waitForTimeout(200)
  await p.screenshot({ path: 'g-regras-pc.png', fullPage: true })
  await admin.p.reload()
  await campo('Inscrição').fill('300')
  await botao(admin.p, 'Salvar regras').click()
  ok(
    'explica por que não muda',
    (await ve(admin.p.getByText('Já há pagamentos confirmados.'))) &&
      (await campo('Inscrição').inputValue()) === '300',
  )
})

await caso('regras travadas', async () => {
  const { p } = admin
  await fetch(`${API}/teste/jogo/1`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prazo: -60, estado: 'ao_vivo', gols: [0, 0] }),
  })
  await botao(p, 'Salvar regras').click()
  ok(
    'depois do primeiro jogo, só leitura',
    (await ve(p.getByText('O campeonato começou, e as regras não mudam mais.'))) &&
      (await p.locator('main input').count()) === 0 &&
      (await botao(p, 'Salvar regras').count()) === 0,
  )
  const tela = await texto(p.locator('main'))
  ok(
    'mostra o que ficou valendo',
    /Placar exato 15 pontos/.test(tela) &&
      /Só o resultado Vencedor ou empate 7 pontos/.test(tela) &&
      !/saldo|Gols de um/.test(tela) &&
      /Inscrição 200 reais/.test(tela) &&
      /Taxa do administrador.*?10%/.test(tela),
    tela,
  )
  await p.getByLabel('Pagar até o início de').selectOption({ label: 'Sem limite' })
  await botao(p, 'Salvar prazo').click()
  ok('o prazo ainda muda', await ve(p.getByText('Hoje não há limite.')))
  await p.screenshot({ path: 'g-travadas.png', fullPage: true })
  await pessoa.p.goto(SITE + '/regras')
  ok('campeão fechado', await ve(pessoa.p.getByText(/^Fechou em \d\d\/\d\d$/)))
})
await terminar()
