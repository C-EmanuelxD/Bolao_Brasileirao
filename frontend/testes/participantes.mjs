// Participantes e convites, com respostas simuladas.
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

const T = 'tok_segredo_1234567890'
/** O que o servidor responderia, a partir de quem está no bolão e da situação de cada um. */
function pagamentos({ gente, situacao, valor }) {
  const pessoas = gente
    .filter((x) => x.participa !== false && (x.ativo || situacao[x.id]))
    .map((x) => {
      const s = situacao[x.id] ?? 'pendente'
      return {
        usuario_id: x.id,
        nome: x.nome,
        email: x.email,
        ativo: x.ativo,
        situacao: s,
        avisou_em: s === 'aguardando' ? '2026-12-25T19:40:00Z' : null,
        pago_em: s === 'pago' ? '2026-12-24T19:40:00Z' : null,
        valor_centavos: s === 'pago' ? 15000 : null,
        pode_confirmar: valor !== null && s !== 'pago',
      }
    })
  const pagos = pessoas.filter((x) => x.situacao === 'pago').length
  const pendentes = pessoas.length - pagos
  return {
    inscricao_centavos: valor,
    pagamento_ate: null,
    pagos,
    pendentes,
    total_pago_centavos: pagos * 15000,
    total_pendente_centavos: valor && pendentes * valor,
    pessoas,
  }
}
async function abrir(w, h, perfil = 'admin', init) {
  const c = await nav.newContext({
    viewport: { width: w, height: h },
    locale: 'pt-BR',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  c.setDefaultTimeout(5000)
  // Todas as baterias abrem páginas ao mesmo tempo.
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  if (init) await p.addInitScript(init)
  vigiar(p, new RegExp(T))
  const nomes = ['Rafa', 'Wagner', 'Élcio', 'Bia', 'Cida', 'Duda', 'Gui', 'Zeca']
  const m = {
    atraso: 0,
    pedidos: [],
    valor: 15000,
    situacao: {},
    gente: nomes.map((nome, i) => ({
      id: i + 1,
      nome,
      email:
        i === 1
          ? 'wagner.um.endereco.de.email.bem.comprido.mesmo@empresadeexemplo.com.br'
          : nome.toLowerCase() + '@exemplo.com',
      perfil: i ? 'participante' : perfil,
      ativo: i !== 7,
      criado_em: '2026-12-20T12:00:00Z',
    })),
    conv: [
      {
        id: 1,
        email: null,
        limite_usos: 10,
        usos: 3,
        situacao: 'valido',
        criado_em: '2026-12-20T12:00:00Z',
        expira_em: '2027-01-10T23:00:00Z',
      },
      {
        id: 2,
        email: 'x@y.com',
        limite_usos: 1,
        usos: 1,
        situacao: 'esgotado',
        criado_em: '2026-12-20T12:00:00Z',
        expira_em: '2027-01-10T23:00:00Z',
      },
    ],
  }
  await p.route('**/api/**', async (r) => {
    const q = new URL(r.request().url()).pathname.replace('/api', ''),
      v = r.request().method(),
      d = r.request().postDataJSON?.() ?? null,
      j = (json, status = 200) => r.fulfill({ status, json })
    if (v !== 'GET' && !q.startsWith('/auth')) {
      m.pedidos.push([v, q, d])
      if (m.atraso) await new Promise((s) => setTimeout(s, m.atraso))
    }
    if (q === '/auth/renovar')
      return j({ token_acesso: 't', tipo: 'Bearer', expira_em_segundos: 900, usuario: m.gente[0] })
    if (q === '/pagamentos' && m.semPagamentos) return j({ detail: 'Falha' }, 404)
    if (q === '/pagamentos') return j(pagamentos(m))
    if (q === '/premios') {
      const total = pagamentos(m).total_pago_centavos
      return j({
        arrecadado_centavos: total,
        premios: [60, 25, 15].map((percentual, i) => ({
          lugar: i + 1,
          percentual,
          valor_centavos: (total * percentual) / 100,
        })),
      })
    }
    if (q.startsWith('/pagamentos/')) {
      const [, , id, acao] = q.split('/')
      if (m.recusa) return j({ detail: m.recusa }, 409)
      m.situacao[id] = { confirmar: 'pago', recusar: 'nao_encontrado', desfazer: 'pendente' }[acao]
      return j(pagamentos(m).pessoas.find((x) => x.usuario_id == id))
    }
    if (q === '/participantes') return j(m.gente)
    if (q === '/convites' && v === 'GET') return j(m.conv)
    if (q === '/convites') {
      if (d.email === 'bia@exemplo.com')
        return j({ detail: 'Já existe uma conta com este e-mail' }, 409)
      const n = {
        id: (m.seq = (m.seq ?? 8) + 1),
        email: d.email,
        limite_usos: d.limite_usos,
        usos: 0,
        situacao: 'valido',
        criado_em: '2026-12-25T12:00:00Z',
        expira_em: '2027-01-01T23:00:00Z',
      }
      m.conv.unshift(n)
      return j({ ...n, link: SITE + '/convite#' + T, email_enviado: false }, 201)
    }
    if (v === 'DELETE') {
      m.conv = m.conv.filter((x) => '/convites/' + x.id !== q)
      return r.fulfill({ status: 204 })
    }
    if (q.endsWith('/link-senha'))
      return j({ link: SITE + '/redefinir-senha#' + T, expira_em: '2026-12-26T23:00:00Z' })
    if (v === 'PATCH') {
      if (d.participa === false && m.pago)
        return j({ detail: 'Desfaça o pagamento antes de tirar a pessoa do bolão' }, 409)
      if (d.email === 'bia@exemplo.com')
        return j({ detail: 'Já existe uma conta com este e-mail' }, 409)
      const x = m.gente.find((x) => '/participantes/' + x.id === q)
      Object.assign(x, d)
      return j(x)
    }
    if (q === '/eventos') return r.fulfill({ contentType: 'text/event-stream', body: ': ping\n\n' })
    return j({ detail: 'x' }, 404)
  })
  return { c, p, m }
}
const ult = (m) => JSON.stringify(m.pedidos.at(-1))
const dlg = (p) => p.getByRole('dialog')
await Promise.all([
  caso('só organiza com pagamento confirmado', async () => {
    const { c, p, m } = await abrir(360, 780)
    m.pago = true
    m.gente[0].participa = true
    await p.goto(SITE + '/admin/participantes')
    await p.getByRole('button', { name: /^Rafa/ }).click()
    await botao(p, 'Só organiza: Rafa').click()
    await botao(dlg(p), 'Só organizar').click()
    ok(
      'explica que o pagamento precisa ser desfeito',
      await ve(p.getByText('Desfaça o pagamento antes de tirar a pessoa do bolão')),
    )
    ok('a pessoa continua no bolão', m.gente[0].participa)
    await p.screenshot({ path: 'p-pagamento-confirmado.png' })
    await c.close()
  }),
  caso('pagamentos', async () => {
    const { c, p, m } = await abrir(360, 780)
    m.situacao = { 2: 'aguardando', 3: 'pago', 5: 'pago', 8: 'pago' }
    m.gente[0].participa = false
    await p.goto(SITE + '/admin/participantes')
    ok(
      'totais e prêmios só do que foi confirmado',
      (await ve(p.getByText('3 de 7 pagos'))) &&
        (await ve(p.getByText(/R\$\s450,00 recebidos\. Faltam R\$\s600,00\./))) &&
        (await ve(p.getByText(/^R\$\s270,00$/))),
    )
    const titulos = (await p.locator('main h2').allInnerTexts()).slice(0, 4).join('|')
    ok('seções', titulos === 'Pendentes (4)|Pagos (2)|Só organizam (1)|Desativados (1)', titulos)
    const itens = p.locator('li button[aria-expanded]')
    ok('quem avisou vem primeiro', /^Wagner/.test(await itens.first().innerText()))
    ok('aviso não é pago', await ve(itens.first().getByText('Avisou que pagou')))
    await p.waitForTimeout(300)
    await p.screenshot({ path: 'p-pagamentos.png', fullPage: true })
    ok('pagamentos sem rolagem lateral', !(await rolagemLateral(p)))
    const pq = await toquesPequenos(p)
    ok('toque mínimo nos pagamentos', !pq.length, pq.join())

    await botao(p, 'Conferir e confirmar: Wagner').click()
    ok(
      'painel com valor e aviso',
      (await ve(dlg(p).getByText(/^R\$\s150,00$/))) &&
        (await ve(dlg(p).getByText(/^Avisou que pagou .*Confira o valor no seu banco/))),
    )
    await p.screenshot({ path: 'p-confirmar.png' })
    await botao(p, 'Não recebi').click()
    ok(
      'recusa o aviso',
      (await ve(p.getByText('Aviso recusado: Wagner'))) &&
        (await ve(p.getByText('Pagamento não encontrado'))) &&
        ult(m) === '["POST","/pagamentos/2/recusar",null]',
      ult(m),
    )
    await botao(p, 'Confirmar pagamento: Bia').click()
    ok('sem aviso, pede cuidado', await ve(dlg(p).getByText('ainda não avisou que pagou')))
    m.atraso = 400
    const q = m.pedidos.length
    await botao(p, 'Confirmar pagamento').click()
    await botao(p, 'Enviando…').click({ force: true })
    await botao(p, 'Não recebi')
      .click({ timeout: 100 })
      .catch(() => {})
    ok(
      'confirma sem aviso, uma vez só',
      (await ve(p.getByText('Pagamento confirmado: Bia'))) && m.pedidos.length === q + 1,
    )
    m.atraso = 0
    ok('vai para Pagos, com os totais', await ve(p.getByText('4 de 7 pagos')))
    ok(
      'foco vai para o título da lista',
      await p.evaluate(() => /^Pendentes/.test(document.activeElement.textContent)),
    )
    await botao(p, 'Desfazer').click()
    ok(
      'desfaz pelo recado',
      (await ve(p.getByText('Pagamento pendente: Bia'))) && (await ve(p.getByText('3 de 7 pagos'))),
    )
    await p.getByRole('button', { name: /Cida/ }).click()
    ok('valor pago nos detalhes', await ve(p.getByText(/R\$\s150,00, confirmado em 24\/12/)))
    await botao(p, 'Voltar para pendente: Cida').click()
    m.recusa = 'O resultado final já foi publicado. Só o administrador pode reabrir'
    await botao(p, 'Voltar para pendente').click()
    ok('recusa do servidor no painel', await ve(dlg(p).getByText(m.recusa)))
    ok('continua pago', m.situacao[5] === 'pago')
    await c.close()
  }),
  caso('sem valor de inscrição', async () => {
    const { c, p, m } = await abrir(360, 780)
    m.valor = null
    await p.goto(SITE + '/admin/participantes')
    ok(
      'explica e não deixa confirmar',
      (await ve(p.getByText('Valor da inscrição a definir.'))) &&
        (await p.getByRole('button', { name: /^Confirmar/ }).count()) === 0,
    )
    m.semPagamentos = true
    await p.reload()
    ok(
      'pagamentos fora do ar não derrubam a tela',
      (await ve(p.getByText('Não deu para carregar os pagamentos.'))) &&
        (await ve(p.getByText('Ativos (7)'))),
    )
    await c.close()
  }),
  caso('participante', async () => {
    const { c, p } = await abrir(360, 780, 'participante')
    await p.goto(SITE + '/mais')
    await ve(p.getByRole('button', { name: 'Sair' }))
    ok('participante não vê Administração', (await p.getByText('Administração').count()) === 0)
    await p.goto(SITE + '/admin/participantes')
    await p.waitForURL('**/inicio')
    ok('participante não abre a rota', true)
    await c.close()
  }),
  caso('lista e ações', async () => {
    const { c, p, m } = await abrir(360, 780)
    await p.goto(SITE + '/mais')
    await p.getByRole('link', { name: /Administrar o bolão/ }).click()
    await p.getByRole('link', { name: /Participantes e pagamentos/ }).click()
    ok('total só de ativos', await ve(p.getByText('0 de 7 pagos')))
    const n = (await p.locator('li button[aria-expanded]').allInnerTexts())
      .map((texto) => texto.split('\n')[0])
      .join('|')
    ok('ordem e marcas', n === 'Bia|Cida|Duda|Élcio|Gui|Rafa (você), administrador|Wagner|Zeca', n)
    ok('sem menu inferior', (await p.getByRole('navigation', { name: 'Principal' }).count()) === 0)
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'p-lista.png', fullPage: true })
    await p.getByRole('button', { name: /^Rafa/ }).click()
    ok(
      'própria conta sem ações proibidas',
      (await botao(p, 'Editar: Rafa').isVisible()) &&
        (await botao(p, 'Desativar acesso: Rafa').count()) === 0 &&
        (await botao(p, 'Remover administrador: Rafa').count()) === 0,
    )
    await p.getByRole('button', { name: /^Zeca/ }).click()
    ok(
      'desativado sem link de senha',
      (await botao(p, 'Reativar acesso: Zeca').isVisible()) &&
        (await botao(p, 'Nova senha: Zeca').count()) === 0,
    )
    await p.getByRole('button', { name: /^Wagner/ }).click()
    ok('e-mail longo sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'p-aberto.png' })
    const pq = await toquesPequenos(p)
    ok('toque mínimo', !pq.length, pq.join())
    await botao(p, 'Editar: Wagner').click()
    ok(
      'foco no título do painel',
      await p.evaluate(() => document.activeElement.textContent === 'Editar participante'),
    )
    await p.screenshot({ path: 'p-editar.png' })
    await p.getByLabel('E-mail').fill('bia@exemplo.com')
    await botao(p, 'Salvar').click()
    ok(
      '409 no painel, sem perder o texto',
      (await ve(dlg(p).getByText('Já existe uma conta'))) &&
        (await p.getByLabel('E-mail').inputValue()) === 'bia@exemplo.com',
    )
    ok(
      'envia só o que mudou',
      ult(m) === '["PATCH","/participantes/2",{"email":"bia@exemplo.com"}]',
      ult(m),
    )
    await p.keyboard.press('Escape')
    ok(
      'Esc fecha e devolve o foco',
      (await dlg(p).count()) === 0 &&
        (await p.evaluate(
          () => document.activeElement.getAttribute('aria-label') === 'Editar: Wagner',
        )),
    )
    m.atraso = 1500
    await botao(p, 'Editar: Wagner').click()
    await p.getByLabel('Nome').fill('Wagner Silva')
    let q = m.pedidos.length
    await botao(p, 'Salvar').click()
    await botao(p, 'Salvando…').waitFor()
    await p.keyboard.press('Escape')
    await p.keyboard.press('Escape')
    ok('não fecha durante o envio', (await dlg(p).count()) === 1)
    await botao(p, 'Salvando…').click({ force: true })
    ok('salvo', await ve(p.getByText('Dados salvos: Wagner Silva')))
    ok('um envio só', m.pedidos.length === q + 1)
    m.atraso = 0
    await botao(p, 'Desativar acesso: Wagner Silva').click()
    ok(
      'desativa com Desfazer',
      (await ve(p.getByText('Acesso desativado: Wagner Silva'))) &&
        ult(m) === '["PATCH","/participantes/2",{"ativo":false}]',
      ult(m),
    )
    ok('total muda', await ve(p.getByText('0 de 6 pagos')))
    await p.screenshot({ path: 'p-desfazer.png' })
    await botao(p, 'Desfazer').click()
    ok(
      'desfeito',
      (await ve(p.getByText('Acesso reativado: Wagner Silva'))) &&
        ult(m).endsWith('{"ativo":true}]'),
    )
    await p.getByRole('button', { name: /^Bia/ }).click()
    await botao(p, 'Tornar administrador: Bia').click()
    await p.screenshot({ path: 'p-admin.png' })
    q = m.pedidos.length
    ok('pede confirmação', q === m.pedidos.length && (await dlg(p).isVisible()))
    await botao(p, 'Tornar administrador').click()
    ok(
      'virou administrador',
      (await ve(p.getByText('Agora é administrador: Bia'))) &&
        ult(m) === '["PATCH","/participantes/4",{"perfil":"admin"}]',
      ult(m),
    )
    ok('agora pode remover', await botao(p, 'Remover administrador: Bia').isVisible())
    await botao(p, 'Nova senha: Bia').click()
    await botao(p, 'Gerar link').click()
    ok(
      'link de senha',
      (await p.getByLabel('Link', { exact: true }).inputValue()) === SITE + '/redefinir-senha#' + T,
    )
    await botao(p, 'Copiar link').click()
    ok(
      'copiou',
      (await ve(p.getByText('Link copiado.'))) &&
        (await p.evaluate(() => navigator.clipboard.readText())).endsWith(T),
    )
    await p.screenshot({ path: 'p-link.png' })
    await botao(p, 'Fechar').click()
    ok(
      'link some ao fechar',
      !(await p.content()).includes(T) &&
        (await p.evaluate(
          (t) => !JSON.stringify({ ...localStorage, ...sessionStorage }).includes(t),
          T,
        )),
    )
    await botao(p, 'Editar: Rafa').click()
    await p.getByLabel('Nome').fill('Rafa Lima')
    await botao(p, 'Salvar').click()
    await ve(p.getByText('Dados salvos'))
    await p.getByRole('link', { name: 'Voltar' }).click()
    await p.goto(SITE + '/mais')
    await p.getByRole('link', { name: /Minha conta/ }).click()
    ok(
      'nome novo aparece em Minha conta',
      (await p.getByLabel('Nome').inputValue()) === 'Rafa Lima',
    )
    await p.screenshot({ path: 'p-mais.png' })
    await c.close()
  }),
  caso('convites', async () => {
    const { c, p, m } = await abrir(360, 780, 'admin', () => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('x'))
    })
    await p.goto(SITE + '/admin/participantes')
    ok(
      'só convites abertos',
      (await ve(p.getByText('3 de 10 usados'))) && (await p.getByText('x@y.com').count()) === 0,
    )
    await botao(p, 'Convidar').click()
    await p.screenshot({ path: 'p-convidar.png' })
    await p.getByLabel('Quantas pessoas').fill('51')
    await botao(p, 'Criar link de convite').click()
    ok('limite de 50', (await ve(p.getByText('Use um número de 1 a 50.'))) && !m.pedidos.length)
    await p.getByLabel('Quantas pessoas').fill('20')
    await p.getByLabel('Validade').selectOption('15')
    await botao(p, 'Criar link de convite').click()
    ok(
      'convite do grupo',
      (await ve(p.getByText('até completar 20 pessoas'))) &&
        ult(m) === '["POST","/convites",{"email":null,"limite_usos":20,"validade_dias":15}]',
      ult(m),
    )
    await p.screenshot({ path: 'p-convite.png' })
    await botao(p, 'Copiar link').click()
    ok(
      'sem permissão, seleciona o link',
      (await ve(p.getByText('O link está selecionado'))) &&
        (await p.evaluate(() => {
          const i = document.querySelector('dialog input')
          return i.selectionEnd - i.selectionStart === i.value.length
        })),
    )
    await botao(p, 'Fechar').click()
    await botao(p, 'Convidar').click()
    await p.getByLabel('E-mail (opcional)').fill('bia@exemplo.com')
    ok('individual esconde a quantidade', (await p.getByLabel('Quantas pessoas').count()) === 0)
    await botao(p, 'Criar link de convite').click()
    ok('e-mail já cadastrado', await ve(p.getByText('Já existe uma conta')))
    await p.getByLabel('E-mail (opcional)').fill('novo@exemplo.com')
    await botao(p, 'Criar link de convite').click()
    ok(
      'convite individual',
      (await ve(p.getByText('Mande o link você'))) &&
        ult(m) ===
          '["POST","/convites",{"email":"novo@exemplo.com","limite_usos":1,"validade_dias":7}]',
      ult(m),
    )
    await botao(p, 'Fechar').click()
    await botao(p, 'Cancelar convite: novo@exemplo.com').click()
    await botao(p, 'Cancelar convite').click()
    ok(
      'convite cancelado',
      (await ve(p.getByText('Convite cancelado.'))) &&
        ult(m).startsWith('["DELETE","/convites/10"'),
    )
    await p.waitForTimeout(200)
    ok('sai da lista', (await p.getByText('novo@exemplo.com').count()) === 0)
    await c.close()
  }),
  caso('computador', async () => {
    const { c, p, m } = await abrir(1280, 900)
    m.situacao = { 1: 'pago', 2: 'aguardando', 3: 'pago', 4: 'pago' }
    await p.goto(SITE + '/admin/participantes')
    await ve(p.getByText('Pendentes (4)'))
    await p.getByRole('button', { name: /^Duda/ }).click()
    await p.waitForTimeout(400)
    ok('pc sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'p-pc.png' })
    await botao(p, 'Criar link de convite').click()
    await p.screenshot({ path: 'p-pc-painel.png' })
    await c.close()
  }),
])
await terminar()
