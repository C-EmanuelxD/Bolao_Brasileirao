// Pagamentos, palpites de todos, zonas e campeão, com o back-end de verdade.
import { API, SITE, botao, caso, nav, ok, rolagemLateral, terminar, ve, vigiar } from './comum.mjs'

const chamar = async (caminho, { metodo = 'GET', dados, token } = {}) => {
  const resposta = await fetch(API + caminho, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      origin: SITE,
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: dados && JSON.stringify(dados),
  })
  return resposta.status === 204 ? null : resposta.json()
}
const contaDe = (n) =>
  n === 0
    ? { email: 'admin@exemplo.com', senha: 'senha-admin-1' }
    : { email: `p${n}@exemplo.com`, senha: 'senha-pessoa-1' }
const tokenDe = async (n) =>
  (await chamar('/auth/login', { metodo: 'POST', dados: contaDe(n) })).token_acesso
/** Faz o papel da Goal API. */
const mudarJogo = (id, dados) => chamar(`/teste/jogo/${id}`, { metodo: 'POST', dados })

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

const admin = await tokenDe(0)
const regras = await chamar('/regras', { token: admin })
const palpitar = async (n, gols, jogo_id = 1) =>
  chamar('/palpites', {
    metodo: 'PUT',
    token: await tokenDe(n),
    dados: { palpites: [{ jogo_id, gols_mandante: gols[0], gols_visitante: gols[1] }] },
  })
await Promise.all([palpitar(1, [2, 1]), palpitar(2, [1, 0]), palpitar(3, [0, 2])])

await caso('inscrição', async () => {
  const pessoa = await entrar(1, 390, 800)
  const organiza = await entrar(0, 1280, 900)
  await pessoa.p.goto(SITE + '/conta')
  ok('sem valor, nada a pagar', await ve(pessoa.p.getByText('Valor a definir')))
  await organiza.p.goto(SITE + '/admin/participantes')
  ok(
    'administrador vê que falta o valor',
    await ve(organiza.p.getByText('Valor da inscrição a definir')),
  )

  const { placar_exato, resultado } = regras
  const { bonus_campeao, premio_primeiro, premio_segundo, premio_terceiro, taxa } = regras
  await chamar('/regras', {
    metodo: 'PUT',
    token: admin,
    dados: {
      ...{ placar_exato, resultado },
      ...{ bonus_campeao, premio_primeiro, premio_segundo, premio_terceiro, taxa },
      inscricao_centavos: 15000,
    },
  })
  // A tela descobre o valor sozinha.
  await botao(pessoa.p, 'Já paguei').click()
  ok('avisou', await ve(pessoa.p.getByText('Aguardando confirmação')))
  ok(
    'o aviso chega ao administrador sem recarregar',
    await ve(botao(organiza.p, 'Conferir e confirmar: Pessoa 1')),
  )
  ok('mas ninguém está pago', await ve(organiza.p.getByText('0 de 11 pagos')))
  await organiza.p.screenshot({ path: 'i-aviso.png' })
  await botao(organiza.p, 'Conferir e confirmar: Pessoa 1').click()
  await botao(organiza.p, 'Confirmar pagamento').click()
  ok('confirmado', await ve(organiza.p.getByText('1 de 11 pagos')))
  ok('a pessoa vê Pago sem recarregar', await ve(pessoa.p.getByText('Pago', { exact: true })))
  await organiza.p.waitForTimeout(300)
  await organiza.p.screenshot({ path: 'i-pagamentos-pc.png', fullPage: true })
  ok('computador sem rolagem lateral', !(await rolagemLateral(organiza.p)))
  await organiza.p.getByRole('button', { name: /Pessoa 1$/ }).click()
  await botao(organiza.p, 'Desativar acesso: Pessoa 1').click()
  ok(
    'desativado que pagou continua na conta',
    (await ve(organiza.p.getByText('Desativados (1)'))) &&
      (await ve(organiza.p.getByText('1 de 11 pagos'))),
  )
  await botao(organiza.p, 'Desfazer').click()
  ok('reativado', await ve(organiza.p.getByText('Acesso reativado: Pessoa 1')))
  await pessoa.c.close()
  await organiza.c.close()
})

await caso('palpites de todos', async () => {
  const eu = await entrar(2, 390, 800)
  const organiza = await entrar(0, 390, 800)
  await eu.p.goto(SITE + '/jogos/1')
  await organiza.p.goto(SITE + '/jogos/1')
  ok(
    'antes do jogo, ninguém vê os outros, nem o administrador',
    (await ve(eu.p.getByText('Os dos outros aparecem quando o jogo começar.'))) &&
      (await ve(organiza.p.getByText('Os dos outros aparecem quando o jogo começar.'))) &&
      (await organiza.p.getByText('Pessoa 1').count()) === 0,
  )
  await mudarJogo(1, { prazo: -60, estado: 'ao_vivo', gols: [1, 0] })
  ok('o gol chega sozinho', await ve(eu.p.getByText('Você está cravando o placar')))
  ok(
    'e revela os de todos',
    (await ve(eu.p.getByText('Pessoa 1', { exact: true }))) &&
      (await ve(organiza.p.getByText('Pessoa 3', { exact: true }))) &&
      (await ve(eu.p.getByText('Não palpitou'))),
  )
  await mudarJogo(1, { estado: 'ao_vivo', gols: [2, 0] })
  ok('outro gol muda os pontos', await ve(eu.p.getByText('Você está acertando o resultado')))
  await eu.p.goto(SITE + '/jogos')
  const selo = eu.p.locator('a[href="/jogos/1"]').getByRole('img')
  ok(
    'provisório na lista',
    (await ve(selo)) && (await selo.getAttribute('aria-label')) === '5 pontos provisórios',
  )
  await mudarJogo(1, { estado: 'intervalo', gols: [2, 0] })
  const aoVivo = eu.p.locator('section', {
    has: eu.p.getByRole('heading', { name: 'Ao vivo', exact: true }),
  })
  ok(
    'o intervalo aparece sozinho, na seção ao vivo e com os pontos',
    (await ve(aoVivo.locator('a[href="/jogos/1"]').getByText('Intervalo', { exact: true }))) &&
      (await selo.getAttribute('aria-label')) === '5 pontos provisórios',
  )
  await mudarJogo(1, { estado: 'encerrado', gols: [2, 0] })
  ok(
    'encerrado vira definitivo sem recarregar',
    await ve(
      eu.p
        .locator('a[href="/jogos/1"]')
        .getByRole('img', { name: '5 pontos definitivos', exact: true }),
    ),
  )
  await eu.p.screenshot({ path: 'i-jogos.png', fullPage: true })
  await eu.c.close()
  await organiza.c.close()
})

await caso('ranking', async () => {
  // O jogo 1 terminou 2 x 0. O 2 começa agora.
  const { c, p } = await entrar(2, 390, 800)
  await p.getByRole('link', { name: 'Ranking' }).click()
  const linha = (nome) => p.locator('tbody tr').filter({ hasText: nome })
  ok('só definitivos', await ve(p.getByText('todos os pontos são definitivos')))
  ok('acertei o resultado', /5$/.test(await linha('(você)').innerText()))
  await palpitar(3, [1, 1], 2)
  await palpitar(1, [3, 1], 2)
  await mudarJogo(2, { prazo: -60, estado: 'ao_vivo', gols: [1, 1] })
  ok(
    'o ponto provisório chega sem recarregar',
    (await ve(p.getByText('Posições provisórias: 1 jogo em andamento.'))) &&
      (await ve(linha('Pessoa 3').getByRole('img', { name: '15 pontos provisórios' }))),
  )
  ok('quem passou na frente', await ve(linha('Pessoa 3').getByText(/, sobe \d+/)))
  await botao(p, 'Definitivo').click()
  await p.getByText('Só os jogos encerrados.').waitFor()
  ok('definitivo sem provisórios', (await p.getByRole('img', { name: /provis/ }).count()) === 0)
  await botao(p, 'Agora').click()
  await linha('Pessoa 3').getByRole('link').click()
  ok(
    'pontos da outra pessoa',
    (await ve(p.getByText('Rodada 1: 15 pontos'))) && (await ve(p.getByText('Palpite 1 x 1'))),
  )
  ok('palpite dos jogos por vir fica oculto', await ve(p.getByText('Os palpites ficam ocultos')))
  await p.screenshot({ path: 'i-pontos.png', fullPage: true })
  await mudarJogo(2, { estado: 'encerrado', gols: [1, 2] })
  ok('gol no fim tira os pontos na hora', await ve(p.getByText('Rodada 1: 0 pontos')))
  await c.close()
})

await caso('palpite mudado aparece no detalhe', async () => {
  const { c, p } = await entrar(5, 1280, 800)
  await p.goto(SITE + '/jogos')
  await p.locator('a[href="/jogos/3"]').click()
  ok('ainda sem palpite', await ve(p.getByText('Você ainda não palpitou')))
  await p.getByRole('link', { name: 'Palpitar', exact: true }).click()
  await p.locator('#gol-3-0').focus()
  await p.keyboard.type('31')
  ok('salvou', await ve(p.locator('#palpite-3').getByText('Salvo', { exact: true })))
  // Sem resposta nova do servidor, vale o que já está na tela.
  await p.route('**/api/jogos/3/palpites', () => {})
  await p.goBack()
  const meu = p.getByLabel('Seu palpite')
  await meu.waitFor()
  ok('detalhe já mostra o novo', /3\s*x\s*1/.test(await meu.innerText()), await meu.innerText())
  await c.close()
})

await caso('jogo adiado de outra rodada', async () => {
  const { c, p } = await entrar(4, 390, 800)
  await p.goto(SITE + '/palpites?rodada=2')
  await p.locator('[id^=palpite-]').first().waitFor()
  ok('fora da rodada atual, sem aviso', (await p.getByText('Jogos adiados').count()) === 0)
  await c.close()
})
await terminar()
