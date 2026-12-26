// Inscrição esquecida até o primeiro jogo, com o back-end de verdade.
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

async function entrar(email, senha, w, h) {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(6000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  vigiar(p)
  await p.goto(SITE + '/entrar')
  await p.getByLabel('E-mail').fill(email)
  await p.getByLabel('Senha', { exact: true }).fill(senha)
  await botao(p, 'Entrar').click()
  await p.waitForURL('**/inicio')
  return p
}

await fetch(`${API}/teste/jogo/1`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ prazo: -60, estado: 'ao_vivo', gols: [0, 0] }),
})
const [admin, outro, pessoa] = await Promise.all([
  entrar('admin@exemplo.com', 'senha-admin-1', 360, 780),
  entrar('admin@exemplo.com', 'senha-admin-1', 1280, 900),
  entrar('p1@exemplo.com', 'senha-pessoa-1', 390, 800),
])
const campo = admin.getByLabel('Inscrição', { exact: true })
const janela = admin.getByRole('dialog')

await caso('do painel até o campo', async () => {
  await pessoa.goto(SITE + '/conta')
  ok('a pessoa vê que falta o valor', await ve(pessoa.getByText('Valor a definir')))
  await outro.goto(SITE + '/admin/regras')
  await outro.getByRole('heading', { name: 'Valor da inscrição' }).waitFor()
  await outro.waitForTimeout(300)
  await outro.screenshot({ path: 'v-pc.png', fullPage: true })
  await admin.goto(SITE + '/admin')
  await admin.getByRole('link', { name: 'Definir o valor' }).click()
  ok('o botão do painel leva a um campo que funciona', await ve(campo))
  ok(
    'só o valor e o prazo podem mudar',
    (await admin.locator('main input').count()) === 1 &&
      (await botao(admin, 'Salvar regras').count()) === 0 &&
      (await admin.getByText('A definir', { exact: true }).count()) === 0,
  )
  ok('sem rolagem lateral', !(await rolagemLateral(admin)))
  const pequenos = await toquesPequenos(admin)
  ok('toque mínimo', !pequenos.length, pequenos.join())
  await admin.screenshot({ path: 'v-celular.png', fullPage: true })
})

await caso('conferência', async () => {
  await botao(admin, 'Definir valor').click()
  ok('vazio não passa', await ve(admin.getByText('Digite o valor.')))
  await campo.fill('1,5,0')
  await botao(admin, 'Definir valor').click()
  ok(
    'valor que não se entende não passa',
    (await ve(admin.getByText('Digite um valor de até 100.000 reais'))) &&
      (await janela.count()) === 0,
  )
  await campo.fill('150')
  await botao(admin, 'Definir valor').click()
  ok('pede confirmação', await ve(janela.getByText(/^Inscrição de R\$\s150,00\?$/)))
  await admin.screenshot({ path: 'v-confirmar.png' })
  await botao(janela, 'Voltar').click()
  ok(
    'voltar não grava nada e mantém o que foi digitado',
    (await campo.inputValue()) === '150' && (await ve(pessoa.getByText('Valor a definir'))),
  )
})

await caso('definir uma vez', async () => {
  await botao(admin, 'Definir valor').click()
  await botao(janela, 'Definir valor').click()
  ok('avisa que valeu', await ve(admin.getByText('Valor da inscrição definido.')))
  ok(
    'vira só leitura',
    (await ve(admin.getByText('150 reais'))) && (await admin.locator('main input').count()) === 0,
  )
  ok('o outro administrador também perde o campo', await ve(outro.getByText('150 reais')))
  ok('a pessoa já pode avisar que pagou', await ve(botao(pessoa, 'Já paguei')))
  await admin.goto(SITE + '/admin')
  ok('sai das pendências', await ve(admin.getByText('Nada esperando você agora.')))
})
await terminar()
