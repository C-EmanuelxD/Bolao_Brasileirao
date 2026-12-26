// Login, convite e senha, com o back-end de verdade.
import { API, SITE, caso, nav, ok, rolagemLateral, terminar, ve, vigiar } from './comum.mjs'

const novo = async (w = 360, h = 780) => {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(8000)
  c.setDefaultNavigationTimeout(20_000)
  return c
}
const pag = async (c) => {
  const p = await c.newPage()
  vigiar(p)
  return p
}
const temTexto = (p, texto) => ve(p.getByText(texto))

/** Confere, em Minha conta, quem está usando o site. */
const dentro = async (p, e) => {
  await p.getByRole('link', { name: 'Mais', exact: true }).click()
  await p.getByRole('link', { name: /Minha conta/ }).click()
  const v = await p.getByLabel('E-mail').inputValue()
  await p.getByRole('link', { name: 'Voltar' }).click()
  await p.getByRole('heading', { name: 'Mais' }).waitFor()
  return v === e
}
const post = async (u, d, t) =>
  (
    await fetch(API + u, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(t && { authorization: 'Bearer ' + t }) },
      body: JSON.stringify(d),
    })
  ).json()

const adm = (await post('/auth/login', { email: 'admin@exemplo.com', senha: 'senha-admin-1' }))
  .token_acesso
const cv = (d) => post('/convites', d, adm)
const aberto = await cv({ limite_usos: 5 }),
  pessoal = await cv({ email: 'bia@exemplo.com' })

const c1 = await novo(),
  p = await pag(c1)
await caso('login', async () => {
  await p.goto(SITE + '/')
  await p.getByRole('button', { name: 'Entrar' }).waitFor()
  ok('sem sessão vai para /entrar', p.url() === SITE + '/entrar', p.url())
  await p.waitForTimeout(700)
  ok(
    'fonte da placa carregada',
    await p.evaluate(() =>
      [...document.fonts].some(
        (f) => f.family.includes('Extra Condensed') && f.status === 'loaded',
      ),
    ),
  )
  ok('sem rolagem lateral 360', !(await rolagemLateral(p)))
  await p.screenshot({ path: 'entrar.png' })
  await p.getByRole('button', { name: 'Entrar' }).click()
  ok('valida vazio', await temTexto(p, 'Digite sua senha.'))
  await p.waitForTimeout(100)
  ok('foco no 1º erro', await p.evaluate(() => document.activeElement.type === 'email'))
  await p.screenshot({ path: 'entrar-erro.png' })
  await p.getByLabel('E-mail').fill('admin@exemplo.com')
  await p.getByLabel('Senha', { exact: true }).fill('errada')
  await p.keyboard.press('Enter')
  ok('senha errada', await temTexto(p, 'E-mail ou senha incorretos'))
  await p.getByLabel('Senha', { exact: true }).fill('senha-admin-1')
  await p.keyboard.press('Enter')
  ok('entrou', await dentro(p, 'admin@exemplo.com'))
  ok('foi para Mais', p.url() === SITE + '/mais')
  await p.screenshot({ path: 'inicio.png' })
  await p.reload()
  ok('recarregar mantém sessão', await dentro(p, 'admin@exemplo.com'))
  ok(
    'token fora do storage',
    // O token é um JWT, e todo JWT começa por "eyJ".
    await p.evaluate(
      () => !/eyJ|token/i.test(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])),
    ),
  )
  await p.goto(SITE + '/entrar')
  ok('logado não vê /entrar', await dentro(p, 'admin@exemplo.com'))
  const r = await p.evaluate(async () => {
    const m = await import('/src/services/api.ts')
    m.guardarToken('vencido')
    let n = 0
    const o = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function (a, u) {
      if (u.includes('renovar')) n++
      return o.apply(this, arguments)
    }
    const x = await Promise.all([
      m.api.get('/auth/eu'),
      m.api.get('/auth/eu'),
      m.api.get('/clubes'),
    ])
    return [x[0].data.nome, x[2].status, n]
  })
  ok(
    'token vencido renova uma vez só',
    r[0] === 'Admin Teste' && r[1] === 200 && r[2] === 1,
    JSON.stringify(r),
  )
  await p.getByRole('button', { name: 'Sair' }).click()
  ok('sair', await temTexto(p, 'Esqueci a senha'))
  await p.reload()
  ok('continua fora após recarregar', await temTexto(p, 'Esqueci a senha'))
})
await caso('esqueci', async () => {
  await p.getByRole('link', { name: 'Esqueci a senha' }).click()
  await p.getByRole('heading', { name: 'Esqueceu a senha?' }).waitFor()
  ok('foco no título', await p.evaluate(() => document.activeElement.tagName === 'H1'))
  await p.getByLabel('E-mail da sua conta').fill('admin@exemplo.com')
  await p.getByRole('button', { name: 'Enviar link' }).click()
  ok('sem e-mail configurado, explica', await temTexto(p, 'Peça um link ao administrador'))
  await p.screenshot({ path: 'esqueci.png' })
})
await caso('esqueci com e-mail', async () => {
  await p.route('**/senha/esqueci', (r) =>
    r.fulfill({
      status: 202,
      json: { mensagem: 'Se o e-mail estiver cadastrado, você receberá um link.' },
    }),
  )
  await p.getByRole('button', { name: 'Enviar link' }).click()
  ok('confirma o envio (resposta simulada)', await temTexto(p, 'Confira também o spam'))
})
const c2 = await novo(),
  q = await pag(c2)
await caso('convite', async () => {
  await q.goto(aberto.link)
  await q.getByLabel('Seu nome').waitFor()
  ok('convite sem rolagem lateral', !(await rolagemLateral(q)))
  await q.screenshot({ path: 'convite.png', fullPage: true })
  await q.getByLabel('Seu nome').fill('Duda')
  await q.getByLabel('E-mail').fill('admin@exemplo.com')
  await q.getByLabel('Crie uma senha').fill('curta')
  await q.getByRole('button', { name: 'Criar conta' }).click()
  ok('senha curta', await temTexto(q, 'Use de 8 a 128'))
  await q.getByLabel('Crie uma senha').fill('senha-duda-1')
  await q.getByRole('button', { name: 'Mostrar senha' }).click()
  ok('mostrar senha', (await q.getByLabel('Crie uma senha').getAttribute('type')) === 'text')
  await q.getByRole('button', { name: 'Criar conta' }).click()
  ok('e-mail repetido', await temTexto(q, 'Já existe uma conta com este e-mail'))
  await q.getByLabel('E-mail').fill('duda@exemplo.invalid')
  await q.getByRole('button', { name: 'Criar conta' }).click()
  ok('422 do servidor marca o campo', await temTexto(q, 'Confira o e-mail.'))
  await q.getByLabel('E-mail').fill('duda@exemplo.com')
  await q.getByRole('button', { name: 'Criar conta' }).click()
  ok('conta criada e entrou', await dentro(q, 'duda@exemplo.com'))
})
await caso('convite pessoal e inválido', async () => {
  const c = await novo(),
    t = await pag(c)
  await t.goto(pessoal.link)
  const e = t.getByLabel('E-mail')
  await e.waitFor()
  ok(
    'e-mail do convite preenchido e travado',
    (await e.inputValue()) === 'bia@exemplo.com' && !(await e.isEditable()),
  )
  await t.goto(SITE + '/convite#abc')
  ok('link cortado', await temTexto(t, 'Este convite não vale mais'))
  await t.goto(SITE + '/convite')
  ok('sem token', await temTexto(t, 'Este convite não vale mais'))
  await t.screenshot({ path: 'convite-invalido.png' })
  await c.close()
})
await caso('convite com o resultado publicado', async () => {
  const c = await novo(),
    t = await pag(c)
  const recusa = 'O resultado final já foi publicado. Só o administrador pode reabrir'
  await t.route('**/auth/cadastro', (r) => r.fulfill({ status: 409, json: { detail: recusa } }))
  await t.goto(aberto.link)
  await t.getByLabel('Seu nome').fill('Atrasado')
  await t.getByLabel('E-mail').fill('atrasado@exemplo.com')
  await t.getByLabel('Crie uma senha').fill('senha-longa-1')
  await t.getByRole('button', { name: 'Criar conta' }).click()
  ok(
    'explica que o bolão terminou (resposta simulada)',
    await temTexto(t, 'não entram contas novas'),
  )
  ok('mantém o que foi digitado', (await t.getByLabel('Seu nome').inputValue()) === 'Atrasado')
  await c.close()
})
await caso('nova senha', async () => {
  const duda = (
    await (
      await fetch(API + '/participantes', { headers: { authorization: 'Bearer ' + adm } })
    ).json()
  ).find((u) => u.nome === 'Duda')
  const l = (await post(`/participantes/${duda.id}/link-senha`, {}, adm)).link
  await q.goto(l)
  await q.getByLabel('Nova senha').fill('123')
  await q.getByRole('button', { name: 'Salvar' }).click()
  ok('nova senha curta', await temTexto(q, 'Use de 8 a 128'))
  await q.screenshot({ path: 'redefinir.png' })
  await q.getByLabel('Nova senha').fill('senha-nova-9')
  await q.getByRole('button', { name: 'Salvar' }).click()
  ok('senha alterada', await temTexto(q, 'Senha alterada'))
  await q.screenshot({ path: 'redefinida.png' })
  await q.getByRole('link', { name: 'Entrar' }).click()
  await q.getByLabel('E-mail').fill('duda@exemplo.com')
  await q.getByLabel('Senha', { exact: true }).fill('senha-nova-9')
  await q.keyboard.press('Enter')
  ok('entra com a nova senha', await dentro(q, 'duda@exemplo.com'))
  const c = await novo(),
    t = await pag(c)
  await t.goto(l)
  await t.getByLabel('Nova senha').fill('outra-senha-1')
  await t.getByRole('button', { name: 'Salvar' }).click()
  ok('link usado', await temTexto(t, 'Este link não vale mais'))
  await t.goto(SITE + '/redefinir-senha')
  ok('link sem token', await temTexto(t, 'Este link não vale mais'))
  await c.close()
})
await caso('trocar senha de verdade', async () => {
  const c = await novo(),
    t = await pag(c)
  await t.goto(SITE + '/entrar')
  const entrar = async (x, s) => {
    await x.getByLabel('E-mail').fill('duda@exemplo.com')
    await x.getByLabel('Senha', { exact: true }).fill(s)
    await x.keyboard.press('Enter')
  }
  await entrar(t, 'senha-nova-9')
  await t.getByRole('link', { name: 'Mais', exact: true }).waitFor()
  await q.goto(SITE + '/conta')
  await q.getByRole('button', { name: 'Trocar senha' }).click()
  await q.getByLabel('Senha atual').fill('errada-123')
  await q.getByLabel('Nova senha').fill('senha-final-7')
  await q.getByRole('button', { name: 'Salvar nova senha' }).click()
  ok('real: senha atual errada', await temTexto(q, 'Senha atual incorreta'))
  await q.getByLabel('Senha atual').fill('senha-nova-9')
  await q.getByRole('button', { name: 'Salvar nova senha' }).click()
  ok('real: senha alterada', await temTexto(q, 'Senha alterada.'))
  await q.reload()
  ok('real: este aparelho continua', await dentro(q, 'duda@exemplo.com'))
  await q.goto(SITE + '/conta')
  ok('real: linha do campeão', await temTexto(q, 'Seu campeão'))
  await t.reload()
  ok('real: o outro aparelho cai', await temTexto(t, 'Esqueci a senha'))
  await entrar(t, 'senha-nova-9')
  ok('real: senha antiga falha', await temTexto(t, 'E-mail ou senha incorretos'))
  await entrar(t, 'senha-final-7')
  ok('real: senha nova entra', await dentro(t, 'duda@exemplo.com'))
  await c.close()
})
await caso('sem servidor', async () => {
  const c = await novo(),
    t = await pag(c)
  await t.route('**/api/**', (r) => r.abort())
  await t.goto(SITE + '/')
  ok(
    'avisa que o servidor não respondeu',
    await temTexto(t, 'Não foi possível falar com o servidor'),
  )
  await t.screenshot({ path: 'sem-servidor.png' })
  await t.unroute('**/api/**')
  await t.getByRole('button', { name: 'Tentar de novo' }).click()
  ok('tentar de novo', await temTexto(t, 'Esqueci a senha'))
  await c.close()
})
await caso('computador', async () => {
  const c = await novo(1440, 900),
    t = await pag(c)
  await t.goto(SITE + '/entrar')
  await t.getByRole('button', { name: 'Entrar' }).waitFor()
  await t.evaluate(() => document.fonts.ready)
  await t.screenshot({ path: 'pc.png' })
  await c.close()
})
await terminar()
