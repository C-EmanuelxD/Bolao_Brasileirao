// Palpites e campeão, com o back-end de verdade. Recebe os nomes dos casos.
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

const linha = (p, id) => p.locator('#palpite-' + id),
  gol = (p, id, l) => p.locator(`#gol-${id}-${l}`)
const focado = (p, id) => ve(p.locator(`#${id}:focus`))
const diaEmBrasilia = (data) =>
  new Date(data).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
/** Faz o papel da Goal API. */
const mudar = (id, d) =>
  fetch(`${API}/teste/jogo/${id}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(d),
  })
const tokens = {}
async function noServidor(n, rodada = 1) {
  tokens[n] ??= (
    await (
      await fetch(API + '/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: SITE },
        body: JSON.stringify({
          email: n === 0 ? 'admin@exemplo.com' : `p${n}@exemplo.com`,
          senha: n === 0 ? 'senha-admin-1' : 'senha-pessoa-1',
        }),
      })
    ).json()
  ).token_acesso
  const r = await (
    await fetch(`${API}/palpites?rodada=${rodada}`, {
      headers: { authorization: 'Bearer ' + tokens[n] },
    })
  ).json()
  return Object.fromEntries(
    r.jogos.map((j) => [
      j.jogo.id,
      j.palpite ? `${j.palpite.gols_mandante}x${j.palpite.gols_visitante}` : null,
    ]),
  )
}
async function entrar(n, w, h, ctx) {
  const c = ctx ?? (await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' }))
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
const pelaLista = async (p) => {
  await p.getByRole('link', { name: 'Palpites', exact: true }).click()
  await p.locator('[id^=palpite-]').first().waitFor()
}
const tecla = (p, n) =>
  p
    .getByRole('group', { name: 'Teclado de gols' })
    .getByRole('button', { name: String(n), exact: true })
    .click()
const salvo = (p, id) => ve(linha(p, id).getByText('Salvo', { exact: true }))

const casos = {
  rodada: async () => {
    const { c, p } = await entrar(1, 360, 740)
    await pelaLista(p)
    ok(
      'rodada e contagem',
      (await ve(p.getByText('0 de 7 feitos'))) && (await ve(p.getByText('Aberta para palpites'))),
    )
    // O jogo começa daqui a 1h18. Depois das 22h42 isso é amanhã, e a contagem não aparece.
    const hoje = diaEmBrasilia(Date.now()) === diaEmBrasilia(Date.now() + 1.3 * 60 * 60 * 1000)
    const prazo = await linha(p, 1).innerText()
    ok('prazo pela hora do servidor', /fecha em 1h1\d/.test(prazo) === hoje, prazo)
    ok('adiado reaberto', await ve(linha(p, 7).getByText('Sem nova data, palpite reaberto')))
    await p.waitForTimeout(300)
    await p.screenshot({ path: 'l-inicio.png' })
    await gol(p, 1, 0).click()
    ok('teclado diz o clube', await ve(p.getByText('Gols: Athletico-PR')))
    await tecla(p, 2)
    ok(
      'pula para o visitante',
      (await ve(p.getByText('Gols: Atlético-MG'))) &&
        (await ve(linha(p, 1).getByText('Falta um placar'))),
    )
    await p.waitForTimeout(1200)
    ok('pela metade não é enviado', (await noServidor(1))[1] === null)
    await p.screenshot({ path: 'l-teclado.png' })
    await tecla(p, 1)
    ok('avança de jogo', await ve(p.getByText('Gols: Bahia')))
    ok('salva sozinho', await salvo(p, 1))
    ok('gravado', (await noServidor(1))[1] === '2x1')
    for (const n of [1, 1, 0, 0, 3, 2, 1, 0, 2, 2]) await tecla(p, n)
    ok(
      'último jogo acima do teclado',
      await p.evaluate(
        () =>
          document.querySelector('#palpite-7').getBoundingClientRect().bottom <=
          document.querySelector('[aria-label="Teclado de gols"]').getBoundingClientRect().top + 1,
      ),
    )
    await p.screenshot({ path: 'l-ultimo.png' })
    await tecla(p, 1)
    await tecla(p, 1)
    ok(
      'rodada completa e teclado fecha',
      (await ve(p.getByText('Tudo palpitado'))) &&
        (await p.getByRole('group', { name: 'Teclado de gols' }).count()) === 0,
    )
    for (let i = 1; i <= 7; i++) if (!(await salvo(p, i))) ok('salvo ' + i, false)
    ok(
      'sete no servidor',
      JSON.stringify(Object.values(await noServidor(1))) ===
        '["2x1","1x1","0x0","3x2","1x0","2x2","1x1"]',
      JSON.stringify(await noServidor(1)),
    )
    await gol(p, 1, 1).click()
    await botao(p, 'Apagar').click()
    ok('apagar avisa o que vale', await ve(linha(p, 1).getByText('Continua valendo 2 x 1.')))
    await p.waitForTimeout(1000)
    ok('apagar não apaga no servidor', (await noServidor(1))[1] === '2x1')
    await tecla(p, 1)
    ok('voltar ao mesmo valor', await salvo(p, 1))
    const pq = await toquesPequenos(p)
    ok('toque mínimo', !pq.length, pq.join())
    ok('sem rolagem lateral', !(await rolagemLateral(p)))
    await p.reload()
    ok('continua após recarregar', await ve(p.getByText('Tudo palpitado')))
    await p.getByRole('link', { name: 'Adiantar a rodada 2' }).click()
    ok('adiantar', await ve(p.getByText('0 de 10 feitos')))
    await c.close()
  },
  conexao: async () => {
    const { c, p } = await entrar(2, 390, 800)
    await pelaLista(p)
    await gol(p, 1, 0).click()
    await tecla(p, 1)
    await tecla(p, 0)
    await salvo(p, 1)
    await c.setOffline(true)
    await gol(p, 1, 0).click()
    await tecla(p, 3)
    await tecla(p, 0)
    await gol(p, 2, 0).click()
    await tecla(p, 2)
    await tecla(p, 2)
    await botao(p, 'Fechar').click()
    ok('aviso sem conexão', await ve(p.getByText('Sem conexão: 2 palpites não foram salvos'), 9000))
    ok(
      'diz o que estava salvo',
      (await ve(linha(p, 1).getByText('Antes estava salvo 1 x 0.'))) &&
        (await ve(linha(p, 1).getByText('Não salvo'))),
    )
    await p.evaluate(() => scrollTo(0, 0))
    await p.screenshot({ path: 'l-offline.png' })
    await p.getByRole('link', { name: 'Mais', exact: true }).click()
    await botao(p, 'Sair').click()
    ok('sair pede confirmação', await ve(p.getByText('2 palpites ainda não foram salvos.')))
    await p.screenshot({ path: 'l-sair.png' })
    await botao(p, 'Voltar').click()
    await p.getByRole('link', { name: 'Palpites', exact: true }).click()
    ok('continua ao trocar de tela', await ve(p.getByText('2 palpites não foram salvos')))
    await c.setOffline(false)
    ok('reenvia quando a rede volta', await ve(p.getByText(/2 palpites salvos às/), 14000))
    const s = await noServidor(2)
    ok('gravou os dois', s[1] === '3x0' && s[2] === '2x2', JSON.stringify(s))
    await c.setOffline(true)
    await gol(p, 3, 0).click()
    await tecla(p, 4)
    await tecla(p, 1)
    await ve(p.getByText('1 palpite não foi salvo'), 9000)
    const g = await p.evaluate(() =>
      Object.keys(localStorage).filter((chave) => chave.startsWith('bolao:palpites:')),
    )
    ok('guardado por conta', g.length === 1 && /^bolao:palpites:\d+:3$/.test(g[0]), g.join())
    await p.close()
    await c.setOffline(false)
    const p2 = await c.newPage()
    await p2.goto(SITE + '/jogos')
    await p2.waitForTimeout(2500)
    ok('reabrir o site salva', (await noServidor(2))[3] === '4x1')
    ok(
      'limpa o aparelho',
      (await p2.evaluate(
        () =>
          Object.keys(localStorage).filter((chave) => chave.startsWith('bolao:palpites:')).length,
      )) === 0,
    )
    await c.close()
  },
  semResposta: async () => {
    const { c, p } = await entrar(3, 390, 800)
    await pelaLista(p)
    let perdidas = 0
    await p.route('**/api/palpites', async (r) => {
      if (r.request().method() === 'PUT' && perdidas++ === 0) {
        await r.fetch()
        return r.abort()
      }
      return r.continue()
    })
    await gol(p, 1, 0).click()
    await tecla(p, 1)
    await tecla(p, 0)
    await p.waitForTimeout(1500)
    ok(
      'gravou, mas a resposta se perdeu',
      (await noServidor(3))[1] === '1x0' && (await ve(p.getByText('1 palpite não foi salvo'))),
    )
    await gol(p, 1, 0).click()
    await tecla(p, 2)
    await tecla(p, 0)
    ok(
      'trocar depois não vira conflito',
      (await salvo(p, 1)) && (await p.getByText('outro aparelho').count()) === 0,
    )
    ok('vale o novo', (await noServidor(3))[1] === '2x0')
    await p.unroute('**/api/palpites')
    let n = 0,
      lib
    await p.route('**/api/palpites', async (r) => {
      if (r.request().method() === 'PUT' && n++ === 0)
        await new Promise((x) => {
          lib = x
        })
      return r.continue()
    })
    await gol(p, 2, 0).click()
    await tecla(p, 1)
    await tecla(p, 1)
    ok('salvando', await ve(linha(p, 2).getByText('Salvando…')))
    await p.waitForTimeout(1000)
    await gol(p, 2, 0).click()
    await tecla(p, 5)
    await tecla(p, 1)
    await p.waitForTimeout(1200)
    ok('um envio por vez', n === 1, String(n))
    lib()
    ok('envia o último digitado', (await salvo(p, 2)) && (await noServidor(3))[2] === '5x1')
    await p.unroute('**/api/palpites')
    await p.route('**/api/palpites', (r) =>
      r.request().method() === 'PUT'
        ? r.fulfill({
            status: 200,
            json: {
              agora: '',
              resultados: [
                {
                  jogo_id: 3,
                  situacao: 'invalido',
                  mensagem: 'Este jogo não existe',
                  palpite: null,
                },
              ],
            },
          })
        : r.continue(),
    )
    await gol(p, 3, 0).click()
    await tecla(p, 1)
    await tecla(p, 1)
    ok('mensagem do servidor no jogo', await ve(linha(p, 3).getByText('Este jogo não existe')))
    await c.close()
  },
  conflito: async () => {
    const a = await entrar(4, 390, 800),
      b = await entrar(4, 1280, 800)
    await pelaLista(a.p)
    await pelaLista(b.p)
    await gol(a.p, 1, 0).click()
    await tecla(a.p, 1)
    await tecla(a.p, 0)
    await salvo(a.p, 1)
    await botao(a.p, 'Fechar').click()
    await gol(b.p, 1, 0).click()
    await b.p.keyboard.type('22')
    ok(
      'conflito mostra os dois',
      (await ve(linha(b.p, 1).getByText('mudado para 1 x 0 em outro aparelho'))) &&
        (await ve(botao(b.p, 'Usar 2 x 2'))),
    )
    ok('não sobrescreve sozinho', (await noServidor(4))[1] === '1x0')
    await b.p.screenshot({ path: 'l-conflito.png' })
    await botao(b.p, 'Usar 2 x 2').click()
    ok('usar este', (await salvo(b.p, 1)) && (await noServidor(4))[1] === '2x2')
    await gol(a.p, 1, 0).click()
    await tecla(a.p, 5)
    await tecla(a.p, 5)
    await botao(a.p, 'Ficar com 2 x 2').click()
    ok(
      'ficar com o outro',
      (await salvo(a.p, 1)) &&
        (await gol(a.p, 1, 0).innerText()) === '2' &&
        (await noServidor(4))[1] === '2x2',
      (await linha(a.p, 1).innerText()) + (await noServidor(4))[1],
    )
    await a.c.close()
    await b.c.close()
  },
  computador: async () => {
    const { c, p } = await entrar(5, 1280, 820)
    await pelaLista(p)
    await gol(p, 1, 0).focus()
    await p.keyboard.press('3')
    ok('foco no outro time', await focado(p, 'gol-1-1'))
    await p.keyboard.press('1')
    ok('foco no próximo jogo', await focado(p, 'gol-2-0'))
    await p.keyboard.press('Tab')
    ok('Tab anda', await focado(p, 'gol-2-1'))
    ok('salvo no computador', (await salvo(p, 1)) && (await noServidor(5))[1] === '3x1')
    await gol(p, 1, 1).focus()
    await p.keyboard.press('Backspace')
    ok('apagar no campo', await ve(linha(p, 1).getByText('Falta um placar')))
    await p.keyboard.press('4')
    await salvo(p, 1)
    ok('trocou', (await noServidor(5))[1] === '3x4')
    ok(
      'três próximas rodadas',
      (await ve(p.getByRole('link', { name: /Rodada 4/ }))) && (await ve(p.getByText('0 de 10'))),
    )
    await p.waitForTimeout(300)
    await p.screenshot({ path: 'l-pc.png' })
    ok('sem rolagem lateral no computador', !(await rolagemLateral(p)))
    await c.close()
  },
  campeao: async () => {
    const { c, p } = await entrar(6, 360, 740)
    await p.getByRole('link', { name: 'Mais', exact: true }).click()
    await p.getByRole('link', { name: /Palpite de campeão/ }).click()
    ok('nada escolhido', await ve(botao(p, 'Escolha um clube')))
    await botao(p, 'Flamengo').click()
    await p.screenshot({ path: 'l-campeao.png' })
    await botao(p, 'Confirmar Flamengo').click()
    ok('campeão salvo', await ve(p.getByText('Salvo: Flamengo é o seu palpite')))
    await botao(p, 'Vitória').click()
    await p.evaluate(() => scrollTo(0, 9999))
    ok(
      'confirmar não cobre o último',
      await p.evaluate(() => {
        const b = [...document.querySelectorAll('[aria-label=Clubes] button')]
            .at(-1)
            .getBoundingClientRect(),
          x = [...document.querySelectorAll('button')]
            .find((e) => /Confirmar/.test(e.textContent))
            .getBoundingClientRect()
        return b.bottom <= x.top
      }),
    )
    await botao(p, 'Confirmar Vitória').click()
    await ve(p.getByText('Salvo: Vitória'))
    await p.goto(SITE + '/conta')
    await p.getByRole('link', { name: /Seu campeão: Vitória/ }).click()
    ok('conta abre campeão', await ve(p.getByRole('heading', { name: 'Quem vai ser campeão?' })))
    ok('campeão sem rolagem lateral', !(await rolagemLateral(p)))
    await p.setViewportSize({ width: 1280, height: 800 })
    await p.waitForTimeout(300)
    await p.screenshot({ path: 'l-campeao-pc.png' })
    await c.close()
  },
  soOrganiza: async () => {
    const { c, p } = await entrar(0, 390, 800)
    await p.goto(SITE + '/admin/participantes')
    await p.getByText('Admin Teste').first().click()
    await botao(p, 'Só organiza: Admin Teste').click()
    await p.screenshot({ path: 'l-so.png' })
    await botao(p, 'Só organizar').click()
    ok('só organiza', await ve(p.getByText('Só organiza: Admin Teste')))
    await p.goto(SITE + '/palpites')
    ok('palpites explica', await ve(p.getByText('Sua conta só organiza o bolão')))
    await p.goto(SITE + '/campeao')
    ok('campeão explica', await ve(p.getByText('Sua conta só organiza o bolão')))
    await p.goto(SITE + '/admin/participantes')
    await p.getByText('Admin Teste').first().click()
    await botao(p, 'Voltar a participar: Admin Teste').click()
    await p.getByRole('dialog').getByRole('button', { name: 'Voltar a participar' }).click()
    ok('volta a participar', await ve(p.getByText('Voltou a participar: Admin Teste')))
    await c.close()
  },
}
const fim = {
  prazo: async () => {
    const { c, p } = await entrar(7, 390, 800)
    await pelaLista(p)
    await gol(p, 1, 0).click()
    await tecla(p, 1)
    await tecla(p, 0)
    await salvo(p, 1)
    await gol(p, 2, 0).click()
    await tecla(p, 2)
    await p.route('**/api/palpites', async (r) => {
      if (r.request().method() === 'PUT') await new Promise((x) => setTimeout(x, 2500))
      return r.continue()
    })
    await gol(p, 1, 0).click()
    await tecla(p, 4)
    await tecla(p, 4)
    await p.waitForTimeout(900)
    await mudar(1, { prazo: 0.5 })
    ok(
      'prazo venceu no envio',
      (await ve(linha(p, 1).getByText('Prazo encerrado'))) &&
        (await ve(linha(p, 1).getByText('Vale 1 x 0.'))),
    )
    await p.screenshot({ path: 'l-prazo.png' })
    ok('digitação dos outros continua', (await gol(p, 2, 0).innerText()) === '2')
    await botao(p, 'Entendi').click()
    ok('vai para prazo encerrado', await ve(p.getByRole('heading', { name: 'Prazo encerrado' })))
    ok('servidor ficou com o antigo', (await noServidor(7))[1] === '1x0')
    await mudar(1, { estado: 'ao_vivo', gols: [1, 0] })
    const q = await ve(p.getByRole('img', { name: /pontos provisórios/ }))
    ok('pontos provisórios ao vivo', q)
    await p.locator('h2', { hasText: 'Já começaram' }).scrollIntoViewIfNeeded()
    await p.screenshot({ path: 'l-vivo.png' })
    await mudar(1, { estado: 'encerrado', gols: [1, 0] })
    ok('viram definitivos', await ve(p.getByRole('img', { name: /pontos definitivos/ })))
    await c.close()
    const o = await entrar(6, 390, 800)
    await o.p.goto(SITE + '/campeao')
    ok(
      'campeão fecha e revela',
      (await ve(o.p.getByText('Seu campeão: Vitória'))) &&
        (await ve(o.p.getByText('Pessoa 6 (você)'))),
    )
    await o.p.screenshot({ path: 'l-campeao-fim.png' })
    await o.c.close()
  },
}
await Promise.all(process.argv.slice(2).map((n) => caso(n, casos[n] ?? fim[n])))
await terminar()
