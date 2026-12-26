// Encerrar o bolão e resultado final, com o back-end de verdade. Os casos dependem da ordem.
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
  return p
}
const enviar = async (caminho, dados, token) => {
  const r = await fetch(API + caminho, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(dados),
  })
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const texto = async (alvo) => (await alvo.innerText()).replace(/\s+/g, ' ')
const titulo = (p, name) => ve(p.getByRole('heading', { level: 1, name }))
const conferirTela = async (p, nome) => {
  ok(`${nome} sem rolagem lateral`, !(await rolagemLateral(p)))
  const pequenos = await toquesPequenos(p)
  ok(`${nome} com toque mínimo`, !pequenos.length, pequenos.join())
}

const { token_acesso: token } = await enviar('/auth/login', {
  email: 'admin@exemplo.com',
  senha: 'senha-admin-1',
})
const [admin, largo, pessoa, vencedora] = await Promise.all([
  entrar(0, 360, 780),
  entrar(0, 1280, 900),
  entrar(5, 360, 780),
  entrar(1, 1280, 900),
])

await caso('antes de publicar', async () => {
  await pessoa.goto(SITE + '/mais')
  await pessoa.getByRole('link', { name: /Resultado final.*Disponível no fim/ }).click()
  ok('o resultado espera', await ve(pessoa.getByText('O vencedor ainda não foi divulgado.')))
  await conferirTela(pessoa, 'espera')
  await pessoa.goto(SITE + '/admin/encerrar')
  await pessoa.waitForURL('**/inicio')
  ok('participante não abre a conferência', true)
})

await caso('o que impede', async () => {
  await admin.goto(SITE + '/admin')
  await admin.getByRole('link', { name: /Encerrar o bolão/ }).click()
  ok('título', await titulo(admin, 'Encerrar o bolão'))
  for (const item of [
    '1 jogo não terminou',
    '1 cancelamento a confirmar',
    'Pessoa 9 avisou que pagou',
  ]) {
    ok(`impede: ${item}`, await ve(admin.getByText(item)))
  }
  ok('não oferece publicar', (await botao(admin, 'Homologar e divulgar').count()) === 0)
  ok('não pede campeão com jogo por acabar', (await admin.getByText(/campeão/).count()) === 0)
  await conferirTela(admin, 'conferência')
  await admin.screenshot({ path: 'e-impede.png', fullPage: true })
  await admin.getByRole('link', { name: 'São Paulo x Vasco, rodada 38' }).waitFor()
  await admin.getByRole('link', { name: 'Vila Nova x Vitória, rodada 38' }).click()
  await botao(admin, 'Confirmar o cancelamento').waitFor()
  await admin.getByLabel('Por que está mudando?').fill('Cancelado pela federação')
  await botao(admin, 'Confirmar o cancelamento').click()
  ok('o atalho resolve', await ve(admin.getByText('Jogo corrigido e ranking recalculado.')))
})

await caso('acompanha sozinha', async () => {
  await largo.goto(SITE + '/admin/encerrar')
  await largo.getByText('1 jogo não terminou').waitFor()
  await enviar('/teste/jogo/379', { estado: 'encerrado', gols: [1, 0] })
  ok('jogos completos', await ve(largo.getByText('380 de 380 jogos concluídos')))
  await enviar('/pagamentos/10/recusar', {}, token)
  ok('libera sem recarregar', await ve(botao(largo, 'Homologar e divulgar')))
  const tela = await texto(largo.locator('main'))
  ok(
    'campeão e bônus',
    tela.includes('Palmeiras campeão brasileiro 50 pontos somados para Pessoa 1 e Pessoa 3'),
    tela,
  )
  ok('quem não pagou', tela.includes('3 pagamentos pendentes') && tela.includes('fora dos prêmios'))
  ok(
    'pódio pula quem não pagou',
    /1º Pessoa 1 1\.595 pontos R\$ 720,00 2º Pessoa 2 1\.530 pontos R\$ 300,00 3º Pessoa 3 1\.490 pontos Sem prêmio 4º Pessoa 4 1\.350 pontos R\$ 180,00/.test(
      tela,
    ),
    tela,
  )
  await conferirTela(largo, 'conferência larga')
  await largo.screenshot({ path: 'e-pc.png', fullPage: true })
  await admin.goto(SITE + '/admin/encerrar')
  await botao(admin, 'Homologar e divulgar').waitFor()
  await admin.screenshot({ path: 'e-pronto.png', fullPage: true })
})

await caso('outro campeão exige motivo', async () => {
  await botao(admin, 'Foi outro clube').click()
  await admin.getByLabel('Campeão brasileiro').selectOption({ label: 'Flamengo' })
  ok('mostra o efeito', await ve(admin.getByText('Ninguém acertou')))
  await botao(admin, 'Homologar e divulgar').click()
  ok('pede o motivo', await ve(admin.getByText('Escreva o motivo.')))
  ok(
    'leva ao campo',
    await admin
      .getByLabel('Por que o campeão não é Palmeiras?')
      .evaluate((campo) => campo === document.activeElement),
  )
  await conferirTela(admin, 'troca de campeão')
  await admin.getByLabel('Campeão brasileiro').selectOption({ label: 'Palmeiras (1º da tabela)' })
  ok('volta ao sugerido', await ve(admin.getByText(/50 pontos somados/)))
})

await caso('resultado mudou no meio', async () => {
  // Um código antigo é o que o site envia quando algo muda sem ele saber. A recusa é do servidor.
  await admin.route('**/api/homologacao', (rota) =>
    rota.request().method() === 'POST'
      ? rota.continue({
          postData: JSON.stringify({ ...rota.request().postDataJSON(), codigo: 'antigo' }),
        })
      : rota.fallback(),
  )
  await botao(admin, 'Homologar e divulgar').click()
  ok('explica', await ve(admin.getByText('O resultado mudou. Confira de novo antes de publicar')))
  ok('dá para tentar de novo', await ve(botao(admin, 'Homologar e divulgar')))
  await admin.unroute('**/api/homologacao')
})

await caso('publicar', async () => {
  await pessoa.goto(SITE + '/inicio')
  await vencedora.goto(SITE + '/inicio')
  await botao(admin, 'Homologar e divulgar').click()
  await admin.waitForURL('**/resultado')
  ok('vai ao resultado', await titulo(admin, 'Pessoa 1 venceu'))
  ok('Início muda sozinho', await titulo(pessoa, 'Pessoa 1 venceu'))
  await pessoa.screenshot({ path: 'e-inicio.png' })
  await conferirTela(pessoa, 'Início encerrado')
  await pessoa.getByRole('link', { name: 'Ver o resultado' }).click()
  await pessoa.waitForURL('**/resultado')
  await pessoa.getByRole('link', { name: 'Ver ranking completo' }).waitFor()
  const tela = await texto(pessoa.locator('main'))
  ok(
    'campeão e nota do prêmio',
    tela.includes('Palmeiras foi campeão: 50 pontos para Pessoa 1 e Pessoa 3.') &&
      tela.includes('Só recebe prêmio quem pagou a inscrição.'),
    tela,
  )
  await conferirTela(pessoa, 'resultado')
  await pessoa.screenshot({ path: 'e-resultado.png', fullPage: true })
  await vencedora.goto(SITE + '/resultado')
  await titulo(vencedora, 'Pessoa 1 venceu')
  await vencedora.waitForTimeout(300)
  await conferirTela(vencedora, 'resultado largo')
  await vencedora.screenshot({ path: 'e-resultado-pc.png', fullPage: true })
  await pessoa.getByRole('link', { name: 'Ver ranking completo' }).click()
  ok('ranking final', await ve(pessoa.getByText(/^Resultado final, publicado em/)))
  await pessoa.goto(SITE + '/mais')
  ok(
    'Mais mostra o vencedor',
    await ve(pessoa.getByRole('link', { name: /Resultado final.*Pessoa 1 venceu/ })),
  )
})

await caso('reabrir', async () => {
  await admin.goto(SITE + '/admin/encerrar')
  await botao(admin, 'Reabrir o resultado').click()
  const janela = admin.getByRole('dialog')
  await botao(janela, 'Reabrir o resultado').click()
  ok('exige motivo', await ve(janela.getByText('Escreva o motivo.')))
  await janela.getByLabel('Por que está reabrindo?').fill('Placar errado na rodada 38')
  await admin.screenshot({ path: 'e-reabrir.png' })
  await pessoa.goto(SITE + '/resultado')
  await titulo(pessoa, 'Pessoa 1 venceu')
  await botao(janela, 'Reabrir o resultado').click()
  ok('volta à conferência', await ve(botao(admin, 'Homologar e divulgar')))
  ok('sai do ar para todos', await ve(pessoa.getByText('O vencedor ainda não foi divulgado.')))
  await admin.goto(SITE + '/admin/historico')
  ok('fica no histórico', await ve(admin.getByText(/Placar errado na rodada 38/)))
})

await caso('empate e nomes longos', async () => {
  const linha = (id, nome, posicao, premio) => ({
    ...{ posicao, pessoa: { id, nome }, pontos: 1500, bonus_campeao: 0, total: 1500 },
    ...{ exatos: 100, certos: 0, premio_centavos: premio },
  })
  const podio = [
    linha(2, 'Maria Aparecida Vasconcellos', 1, 51000),
    linha(3, 'Wolfeschlegelsteinhausen', 1, 51000),
    linha(4, 'Bia', 3, 18000),
  ]
  await pessoa.route('**/api/resultado', (rota) =>
    rota.fulfill({
      json: {
        agora: new Date().toISOString(),
        homologado_em: new Date().toISOString(),
        campeao: { id: 1, nome: 'Vitória', escudo: null },
        ...{ acertaram_campeao: [], participantes: 11, podio, premiados: podio },
        ...{ premios: null, minha_linha: null },
      },
    }),
  )
  await pessoa.goto(SITE + '/resultado')
  ok(
    'empatados no título',
    await titulo(pessoa, 'Maria Aparecida Vasconcellos e Wolfeschlegelsteinhausen venceram'),
  )
  ok('ninguém acertou', await ve(pessoa.getByText('Vitória foi campeão, e ninguém acertou.')))
  await conferirTela(pessoa, 'nomes longos')
  await pessoa.screenshot({ path: 'e-empate.png', fullPage: true })
})

await terminar()
