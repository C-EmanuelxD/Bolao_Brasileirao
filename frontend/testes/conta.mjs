// Minha conta e Mais, com respostas simuladas.
import {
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

const INSCRICAO = {
  situacao: 'pendente',
  inscricao_centavos: 15000,
  avisou_em: null,
  pago_em: null,
  pagamento_ate: '2027-05-15T19:00:00Z',
  pode_avisar: true,
}
async function abrir(w, h, extra = {}) {
  const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })
  c.setDefaultTimeout(5000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  vigiar(p, /segredo/)
  const m = {
    atraso: 0,
    pedidos: [],
    senha: 204,
    campeao: {
      agora: '2026-12-26T00:00:00Z',
      fecha_em: '2027-01-27T19:00:00Z',
      aberto: true,
      palpite: null,
    },
    eu: {
      id: 1,
      nome: 'Rafa',
      email: 'rafa@exemplo.com',
      perfil: 'admin',
      ativo: true,
      criado_em: '2026-12-20T12:00:00Z',
    },
  }
  const { campeao, inscricao, ...eu } = extra
  m.inscricao = inscricao && { ...INSCRICAO, ...inscricao }
  Object.assign(m.eu, eu)
  if (campeao !== undefined) m.campeao = campeao
  await p.route('**/api/**', async (r) => {
    const q = new URL(r.request().url()).pathname.replace('/api', ''),
      v = r.request().method(),
      d = r.request().postDataJSON?.() ?? null,
      j = (json, status = 200) => r.fulfill({ status, json })
    if (q === '/auth/renovar')
      return j({ token_acesso: 't', tipo: 'Bearer', expira_em_segundos: 900, usuario: m.eu })
    if (v !== 'GET') {
      m.pedidos.push([v, q, d])
      if (m.atraso) await new Promise((s) => setTimeout(s, m.atraso))
    }
    if (q === '/inscricao') return m.inscricao ? j(m.inscricao) : j({ detail: 'Not Found' }, 404)
    if (q === '/inscricao/aviso') {
      if (m.recusa) return j({ detail: m.recusa }, 409)
      const avisou = v === 'POST'
      Object.assign(m.inscricao, {
        situacao: avisou ? 'aguardando' : 'pendente',
        avisou_em: avisou ? '2026-12-26T20:12:00Z' : null,
        pode_avisar: !avisou,
      })
      return j(m.inscricao)
    }
    if (q === '/palpites/campeao') return m.campeao ? j(m.campeao) : j({ detail: 'Not Found' }, 404)
    if (q === '/auth/senha')
      return m.senha === 204
        ? r.fulfill({ status: 204 })
        : m.senha === 400
          ? j({ detail: 'Senha atual incorreta' }, 400)
          : j({ detail: 'Muitas tentativas. Aguarde 15 minutos ou redefina a senha.' }, 429)
    if (v === 'PATCH') {
      if (d.email) return j({ detail: 'Já existe uma conta com este e-mail' }, 409)
      Object.assign(m.eu, d)
      return j(m.eu)
    }
    if (q === '/auth/sair') return r.fulfill({ status: 204 })
    if (q === '/participantes' || q === '/convites') return j([])
    if (q === '/eventos') return r.fulfill({ contentType: 'text/event-stream', body: ': ping\n\n' })
    return j({ detail: 'x' }, 404)
  })
  return { c, p, m }
}
const ult = (m) => JSON.stringify(m.pedidos.at(-1)),
  dlg = (p) => p.getByRole('dialog')
const at = (p) => p.getByLabel('Senha atual'),
  nv = (p) => p.getByLabel('Nova senha')
await Promise.all([
  caso('participante', async () => {
    const { c, p, m } = await abrir(360, 780, {
      perfil: 'participante',
      nome: 'Maria Aparecida dos Santos Albuquerque de Oliveira',
      email: 'maria.um.endereco.de.email.bem.comprido.mesmo@empresadeexemplo.com.br',
      campeao: null,
    })
    await p.goto(SITE + '/mais')
    await p.getByRole('link', { name: /Minha conta/ }).click()
    ok(
      'participante só lê',
      (await ve(p.getByText('fale com quem organiza'))) &&
        !(await p.getByLabel('Nome').isEditable()) &&
        !(await p.getByLabel('E-mail').isEditable()) &&
        (await botao(p, 'Salvar').count()) === 0,
    )
    await p.waitForTimeout(500)
    ok('sem a rota do campeão, a linha some', (await p.getByText('Seu campeão').count()) === 0)
    ok('sem rolagem lateral', !(await rolagemLateral(p)))
    ok(
      'Mais marcado',
      (await p.getByRole('link', { name: 'Mais', exact: true }).getAttribute('aria-current')) ===
        'page',
    )
    ok('Sair só em Mais', (await botao(p, 'Sair').count()) === 0)
    await p.screenshot({ path: 'c-participante.png' })
    await botao(p, 'Trocar senha').click()
    await at(p).fill('segredo-1')
    await nv(p).fill('segredo-22')
    await botao(p, 'Salvar nova senha').click()
    ok(
      'participante troca a senha',
      (await ve(p.getByText('Senha alterada.'))) && m.pedidos.length === 1,
    )
    await p.getByRole('link', { name: 'Voltar' }).click()
    ok('voltar para Mais', await ve(p.getByRole('heading', { name: 'Mais' })))
    await p.screenshot({ path: 'c-mais-participante.png' })
    await c.close()
  }),
  caso('administrador', async () => {
    const { c, p, m } = await abrir(360, 780)
    await p.goto(SITE + '/conta')
    ok(
      'campeão aberto',
      (await ve(p.getByText('Seu campeão: sem palpite'))) &&
        (await ve(p.getByText('Aberto até 27/01, às 16:00'))),
    )
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'c-conta.png' })
    await botao(p, 'Salvar').click()
    ok('nada mudou, nada enviado', (await ve(p.getByText('Nada mudou'))) && !m.pedidos.length)
    await p.getByLabel('E-mail').fill('bia@exemplo.com')
    await botao(p, 'Salvar').click()
    ok(
      '409 sem perder o texto',
      (await ve(p.getByText('Já existe uma conta'))) &&
        (await p.getByLabel('E-mail').inputValue()) === 'bia@exemplo.com' &&
        ult(m) === '["PATCH","/participantes/1",{"email":"bia@exemplo.com"}]',
      ult(m),
    )
    await p.getByLabel('E-mail').fill('rafa@exemplo.com')
    await p.getByLabel('Nome').fill('R')
    await botao(p, 'Salvar').click()
    ok('nome curto', await ve(p.getByText('de 2 a 80')))
    await p.getByLabel('Nome').fill('Rafa Lima')
    m.atraso = 400
    let q = m.pedidos.length
    await botao(p, 'Salvar').click()
    await botao(p, 'Salvando…').click({ force: true })
    ok(
      'salva só o nome, uma vez',
      (await ve(p.getByText('Dados salvos.'))) &&
        m.pedidos.length === q + 1 &&
        ult(m) === '["PATCH","/participantes/1",{"nome":"Rafa Lima"}]',
      ult(m),
    )
    m.atraso = 0
    await botao(p, 'Trocar senha').click()
    ok(
      'foco no título do painel',
      await p.evaluate(
        () =>
          document.activeElement.textContent === 'Trocar senha' &&
          document.activeElement.tagName === 'H2',
      ),
    )
    await p.screenshot({ path: 'c-senha.png' })
    q = m.pedidos.length
    await botao(p, 'Salvar nova senha').click()
    ok(
      'campos vazios',
      (await ve(p.getByText('Digite sua senha atual.'))) &&
        (await ve(p.getByText('Use de 8 a 128'))) &&
        m.pedidos.length === q,
    )
    await at(p).fill('segredo-x')
    await nv(p).fill('curta')
    await botao(p, 'Salvar nova senha').click()
    await p.waitForTimeout(80)
    ok(
      'nova curta com foco',
      m.pedidos.length === q && (await nv(p).evaluate((e) => e === document.activeElement)),
    )
    await nv(p).fill('segredo-nova')
    m.senha = 400
    await botao(p, 'Salvar nova senha').click()
    ok('senha atual errada no campo', await ve(p.getByText('Senha atual incorreta')))
    await p.waitForTimeout(80)
    ok(
      'foco nela, sem perder o digitado',
      (await at(p).evaluate((e) => e === document.activeElement && e.value === 'segredo-x')) &&
        (await nv(p).inputValue()) === 'segredo-nova' &&
        (await p.getByText('Senha atual incorreta').count()) === 1,
    )
    await p.screenshot({ path: 'c-senha-erro.png' })
    m.senha = 429
    await botao(p, 'Salvar nova senha').click()
    ok('muitas tentativas', await ve(dlg(p).getByText('Aguarde 15 minutos')))
    m.senha = 204
    m.atraso = 500
    q = m.pedidos.length
    await botao(p, 'Salvar nova senha').click()
    await botao(p, 'Salvando…').waitFor()
    await p.keyboard.press('Escape')
    await p.keyboard.press('Escape')
    ok('não fecha durante o envio', (await dlg(p).count()) === 1)
    await botao(p, 'Salvando…').click({ force: true })
    ok('senha alterada', await ve(p.getByText('Senha alterada. Sua conta')))
    ok(
      'envio único com os campos certos',
      m.pedidos.length === q + 1 &&
        ult(m) === '["POST","/auth/senha",{"senha_atual":"segredo-x","senha_nova":"segredo-nova"}]',
      ult(m),
    )
    ok(
      'foco volta ao botão',
      await p.evaluate(() => document.activeElement.textContent === 'Trocar senha'),
    )
    await p.screenshot({ path: 'c-ok.png' })
    await botao(p, 'Trocar senha').click()
    ok(
      'painel reabre vazio',
      (await at(p).inputValue()) === '' && (await nv(p).inputValue()) === '',
    )
    await p.keyboard.press('Escape')
    ok('Esc fecha', (await dlg(p).count()) === 0)
    ok(
      'senha fora do armazenamento',
      await p.evaluate(
        () =>
          !JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('segredo') &&
          !document.documentElement.outerHTML.includes('segredo'),
      ),
    )
    const pq = await toquesPequenos(p)
    ok('toque mínimo', !pq.length, pq.join())
    await p.goto(SITE + '/mais')
    await ve(p.getByText('Participantes'))
    await p.screenshot({ path: 'c-mais.png' })
    await c.close()
  }),
  caso('inscrição pendente', async () => {
    const { c, p, m } = await abrir(360, 780, { perfil: 'participante', inscricao: {} })
    await p.goto(SITE + '/mais')
    ok('Mais mostra a situação', await ve(p.getByText('Nome, senha e inscrição pendente')))
    await p.getByRole('link', { name: /Minha conta/ }).click()
    const quadro = p.getByRole('region', { name: 'Inscrição' })
    ok(
      'pendente com valor e prazo',
      (await ve(quadro.getByText('Inscrição pendente'))) &&
        (await ve(quadro.getByText(/^R\$\s150,00$/))) &&
        (await ve(quadro.getByText('O prazo é 15/05, às 16:00.'))),
    )
    await p.screenshot({ path: 'c-inscricao.png', fullPage: true })
    m.atraso = 2000
    await botao(p, 'Já paguei').click()
    await botao(p, 'Enviando…').click({ force: true })
    ok('aviso enviado', await ve(quadro.getByText('Aguardando confirmação')))
    m.atraso = 0
    ok(
      'avisar não é pagar',
      (await ve(quadro.getByText('Até lá, a inscrição continua pendente.'))) &&
        (await p.getByText('Pago', { exact: true }).count()) === 0,
    )
    ok(
      'um aviso só',
      m.pedidos.length === 1 && ult(m) === '["POST","/inscricao/aviso",null]',
      ult(m),
    )
    await p.screenshot({ path: 'c-aguardando.png', fullPage: true })
    await botao(p, 'Desfazer o aviso').click()
    ok('desfaz o aviso', await ve(botao(p, 'Já paguei')))
    ok('pede para apagar', ult(m).startsWith('["DELETE","/inscricao/aviso"'), ult(m))
    m.recusa = 'O prazo para pagar a inscrição terminou'
    await botao(p, 'Já paguei').click()
    ok('mostra a recusa do servidor', await ve(p.getByText(m.recusa)))
    ok('inscrição sem rolagem lateral', !(await rolagemLateral(p)))
    const pq = await toquesPequenos(p)
    ok('toque mínimo na inscrição', !pq.length, pq.join())
    await c.close()
  }),
  ...[
    [
      'não encontrado',
      { situacao: 'nao_encontrado' },
      'Pagamento não encontrado',
      'Avisar de novo que paguei',
    ],
    ['pago', { situacao: 'pago', pode_avisar: false }, 'Pago', null],
    ['sem valor', { inscricao_centavos: null, pode_avisar: false }, 'Valor a definir', null],
    [
      'vencido',
      { pagamento_ate: '2026-01-01T12:00:00Z', pode_avisar: false },
      'O prazo para pagar terminou em 01/01',
      null,
    ],
  ].map(([nome, inscricao, texto, acao]) =>
    caso(`inscrição: ${nome}`, async () => {
      const { c, p } = await abrir(360, 780, { perfil: 'participante', inscricao })
      await p.goto(SITE + '/conta')
      ok(`inscrição: ${nome}`, await ve(p.getByText(texto)))
      const botoes = await p.getByRole('button', { name: /paguei/i }).allInnerTexts()
      ok(`botão certo: ${nome}`, botoes.join() === (acao ?? ''), botoes.join())
      await p.screenshot({ path: `c-inscricao-${inscricao.situacao ?? nome}.png`, fullPage: true })
      await c.close()
    }),
  ),
  caso('computador', async () => {
    const { c, p } = await abrir(1280, 800, {
      campeao: {
        agora: '2027-02-01T00:00:00Z',
        fecha_em: '2027-01-27T19:00:00Z',
        aberto: false,
        palpite: {
          clube: { id: 1, nome: 'Flamengo', escudo: null },
          versao: 1,
          atualizado_em: '2027-01-02T00:00:00Z',
        },
      },
    })
    await p.goto(SITE + '/jogos')
    const menu = p.getByRole('navigation', { name: 'Principal' })
    ok(
      'menu do computador',
      (await ve(menu.getByRole('link', { name: 'Administrar' }))) &&
        (await menu.getByRole('link', { name: 'Mais' }).count()) === 0,
    )
    await menu.getByRole('link', { name: 'Rafa' }).click()
    ok(
      'campeão fechado',
      (await ve(p.getByText('Seu campeão: Flamengo'))) &&
        (await ve(p.getByText('Fechado em 27/01'))),
    )
    await p.waitForTimeout(400)
    ok('sem Voltar', (await p.getByRole('link', { name: 'Voltar' }).count()) === 0)
    await p.screenshot({ path: 'c-pc.png' })
    await p.getByLabel('Nome').fill('Rafa Lima')
    await p.keyboard.press('Enter')
    ok('nome muda no menu', await ve(menu.getByRole('link', { name: 'Rafa Lima' })))
    await botao(p, 'Trocar senha').click()
    await p.screenshot({ path: 'c-pc-senha.png' })
    await p.keyboard.press('Escape')
    await menu.getByRole('link', { name: 'Administrar' }).click()
    ok('Administrar abre o painel', await ve(p.getByRole('heading', { name: 'Esperando você' })))
    await p.goBack()
    await botao(p, 'Sair').click()
    ok('sair pela conta', await ve(p.getByText('Esqueci a senha')))
    await c.close()
  }),
  caso('classificação no computador', async () => {
    const { c, p } = await abrir(1280, 700)
    await p.goto(SITE + '/classificacao')
    await p.waitForTimeout(500)
    await p.screenshot({ path: 'c-pc-class.png' })
    await c.close()
  }),
  caso('só organiza', async () => {
    const { c, p } = await abrir(360, 700, { participa: false })
    await p.goto(SITE + '/conta')
    await ve(botao(p, 'Salvar'))
    await p.waitForTimeout(400)
    ok(
      'quem só organiza não vê campeão nem ranking',
      (await p.getByText('Seu campeão').count()) === 0 &&
        (await p.getByText('aparece no ranking').count()) === 0,
    )
    await c.close()
  }),
  caso('900 px', async () => {
    const { c, p } = await abrir(900, 700, {
      nome: 'Maria Aparecida dos Santos Albuquerque de Oliveira e Silva',
    })
    await p.goto(SITE + '/conta')
    await ve(p.getByLabel('Nome'))
    await p.waitForTimeout(400)
    ok(
      '900 px com nome longo',
      !(await rolagemLateral(p)) &&
        (await p.getByRole('navigation').first().boundingBox()).height < 80,
    )
    await p.screenshot({ path: 'c-900.png' })
    await c.close()
  }),
  caso('participante no computador', async () => {
    const { c, p } = await abrir(1280, 700, { perfil: 'participante' })
    await p.goto(SITE + '/conta')
    await ve(botao(p, 'Sair'))
    ok(
      'sem Administrar para participante',
      (await p.getByRole('link', { name: 'Administrar' }).count()) === 0,
    )
    await c.close()
  }),
])
await terminar()
