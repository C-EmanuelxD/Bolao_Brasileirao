// Ranking e pontos por rodada, com respostas simuladas. O relógio fica parado em 03/02/2027, 19h.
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

const AGORA = '2027-02-03T22:00:00Z'
const NOMES = ['Duda', 'Marcão', 'Bia', 'Rafa', 'Neto', 'Tati', 'Léo', 'Cida', 'Gui', 'Sandro']
NOMES.push('Paulinha', 'Maria Aparecida dos Santos Albuquerque')
const EU = 4

const andamento = (total, concluidos, em_andamento) => ({
  total,
  concluidos,
  em_andamento,
  por_comecar: total - concluidos - em_andamento,
  parcial: concluidos < total,
})
const linha = (i, extra = {}) => ({
  posicao: i + 1,
  posicao_definitiva: i + 1,
  pessoa: { id: i + 1, nome: NOMES[i] },
  definitivos: 770 - i * 10,
  provisorios: 20,
  bonus_campeao: 0,
  total: 790 - i * 10,
  exatos: 28 - i,
  certos: 74,
  premio_centavos: [99000, 41250, 24750][i] ?? null,
  ...extra,
})
const novoMundo = (extra = {}) => ({ pedidos: [], ate: 20, ...extra })

/** O geral, com 3 jogos em andamento, ou a rodada. */
function ranking(m, visao, rodada) {
  if (m.ranking) return m.ranking(visao, rodada)
  const semProvisorio = visao === 'definitivo'
  let linhas = NOMES.map((_, i) => linha(i))
  linhas[1] = linha(1, { posicao_definitiva: 1 })
  linhas[5] = linha(5, { posicao_definitiva: 7, provisorios: 0, total: 720 })
  linhas[6] = linha(6, { posicao: 6 })
  if (semProvisorio) linhas = linhas.map((x) => ({ ...x, provisorios: 0, total: x.definitivos }))
  if (rodada) {
    linhas = linhas.map((x) => ({
      ...x,
      definitivos: 0,
      total: x.provisorios,
      premio_centavos: null,
    }))
  }
  return {
    agora: AGORA,
    rodada,
    andamento: rodada ? andamento(10, 0, 3) : andamento(380, 190, 3),
    provisorio: !semProvisorio,
    maximo_a_somar: rodada ? 105 : 2805,
    bonus_a_disputar: rodada ? 0 : 50,
    homologado_em: null,
    linhas,
  }
}
const TOTAIS = [35, 45, 30, 50, 40, 25, 55, 35, 45, 40, 30, 60, 35, 40, 20, 45, 50, 35, 30, 20]
const rodadas = (m) =>
  Array.from({ length: 38 }, (_, i) => {
    const disputada = i < m.ate
    const agora = i === 19
    const total = disputada ? TOTAIS[i % 20] : 0
    return {
      rodada: i + 1,
      andamento: agora && disputada ? andamento(10, 0, 3) : andamento(10, disputada ? 10 : 0, 0),
      definitivos: agora ? 0 : total,
      provisorios: agora ? total : 0,
      total,
      exatos: 1,
      certos: 1,
      maximo_a_somar: agora ? 105 : disputada ? 0 : 150,
    }
  })
const jogo = (id, mandante, visitante, estado, gols, extra = {}) => ({
  id,
  rodada: 20,
  mandante: { id: id * 2, nome: mandante, escudo: null },
  visitante: { id: id * 2 + 1, nome: visitante, escudo: null },
  inicio: AGORA,
  prazo_palpite: AGORA,
  palpite_aberto: false,
  estado,
  periodo: null,
  minuto: null,
  gols_mandante: gols?.[0] ?? null,
  gols_visitante: gols?.[1] ?? null,
  estadio: null,
  foi_adiado: false,
  cancelamento_pendente: false,
  corrigido: false,
  atualizado_em: AGORA,
  ...extra,
})
const item = (j, gols, situacao, faixa, pontos, oculto = false) => ({
  jogo: j,
  palpite: gols && { gols_mandante: gols[0], gols_visitante: gols[1] },
  oculto,
  situacao,
  faixa,
  pontos,
})
const detalhe = (m, id, n) => {
  const jogos =
    n === 20
      ? [
          item(
            jogo(1, 'Flamengo', 'Vila Nova', 'ao_vivo', [2, 1]),
            [2, 1],
            'provisorio',
            'placar_exato',
            15,
          ),
          item(jogo(2, 'Cruzeiro', 'Vitória', 'intervalo', [0, 0]), null, 'provisorio', null, 0),
          item(
            jogo(3, 'Corinthians', 'Vasco', 'interrompido', [1, 1]),
            [0, 0],
            'provisorio',
            'resultado',
            5,
          ),
          ...Array.from({ length: 7 }, (_, i) =>
            item(
              jogo(10 + i, 'Santos', 'Bahia', 'agendado'),
              id === EU ? [1, 0] : null,
              'a_disputar',
              null,
              null,
              id !== EU,
            ),
          ),
        ]
      : [
          item(
            jogo(4, 'Palmeiras', 'Bahia', 'encerrado', [2, 0], { corrigido: true }),
            [2, 0],
            'definitivo',
            'placar_exato',
            15,
          ),
          item(
            jogo(5, 'Wolverhampton Wanderers', 'Brighton & Hove Albion', 'cancelado'),
            [1, 0],
            'sem_pontos',
            null,
            null,
          ),
        ]
  return { agora: AGORA, pessoa: { id, nome: NOMES[id - 1] }, resumo: rodadas(m)[n - 1], jogos }
}

async function abrir(w, h, m = novoMundo()) {
  const c = await nav.newContext({
    viewport: { width: w, height: h },
    locale: 'pt-BR',
    timezoneId: 'Asia/Tokyo',
  })
  c.setDefaultTimeout(6000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  vigiar(p)
  await p.clock.setFixedTime(new Date(AGORA))
  await p.route('**/api/**', async (r) => {
    const u = new URL(r.request().url())
    const q = u.pathname.replace('/api', '')
    const j = (body, status = 200) =>
      r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    m.pedidos.push(q + u.search)
    if (q === '/eventos') return r.fulfill({ contentType: 'text/event-stream', body: ':\n\n' })
    if (q === '/auth/renovar') {
      return j({
        token_acesso: 't',
        tipo: 'Bearer',
        expira_em_segundos: 900,
        usuario: {
          id: EU,
          nome: 'Rafa',
          email: 'r@exemplo.com',
          perfil: 'participante',
          participa: true,
          ...m.eu,
        },
      })
    }
    if (q === '/rodadas/atual') return j({ rodada: m.atual ?? 20, jogos: [] })
    if (q === '/ranking') {
      if (m.falha) return j({ detail: 'Falha simulada' }, 400)
      return j(
        ranking(m, u.searchParams.get('visao'), Number(u.searchParams.get('rodada')) || null),
      )
    }
    const partes = q.split('/')
    if (partes[1] === 'ranking') {
      const id = Number(partes[2])
      if (!NOMES[id - 1]) return j({ detail: 'Participante não encontrado' }, 404)
      if (partes[4]) return j(detalhe(m, id, Number(partes[4])))
      const linhas = ranking(m, 'agora', null).linhas
      const geral = linhas.find((x) => x.pessoa.id === id)
      return j({ agora: AGORA, provisorio: !m.ranking, geral, rodadas: rodadas(m) })
    }
    return j({ detail: 'Not Found' }, 404)
  })
  return { c, p, m }
}
const linhaDe = (p, nome) => p.locator('tbody tr').filter({ hasText: nome })

await Promise.all([
  caso('celular', async () => {
    const { c, p } = await abrir(360, 780)
    await p.goto(SITE + '/ranking')
    ok('andamento', await ve(p.getByText('190 de 380 jogos concluídos')))
    ok(
      'avisa que é provisório',
      await ve(p.getByText('Posições provisórias: 3 jogos em andamento.')),
    )
    ok('menu marcado', await ve(p.locator('nav a[aria-current=page]', { hasText: 'Ranking' })))
    const texto = async (nome) => (await linhaDe(p, nome).innerText()).replace(/\s+/g, ' ')
    ok('sobe e cai', /, cai 1/.test(await texto('Marcão')) && /, sobe 1/.test(await texto('Tati')))
    ok('prêmio de hoje', /Prêmio hoje R\$ 990,00/.test(await texto('Duda')), await texto('Duda'))
    ok(
      'empatados repetem a posição',
      /^6º/.test(await texto('Tati')) && /^6º/.test(await texto('Léo')),
    )
    ok(
      'provisórios em meia placa, com texto',
      await ve(linhaDe(p, 'Duda').getByRole('img', { name: '20 pontos provisórios' })),
    )
    ok(
      'minha linha em destaque',
      (await ve(p.getByText('Rafa (você)'))) &&
        (await linhaDe(p, 'Rafa').evaluate((e) => getComputedStyle(e).backgroundColor)) ===
          'rgb(221, 228, 252)',
    )
    ok(
      'o que falta e o desempate',
      await ve(
        p.getByText(
          /Faltam começar 187 jogos: cada pessoa ainda pode somar até 2\.805 pontos, mais 50 do campeão\. No empate/,
        ),
      ),
    )
    ok(
      'sem atalho quando a linha está à vista',
      (await p.getByText('Ver minha posição').count()) === 0,
    )
    ok('ranking sem rolagem lateral', !(await rolagemLateral(p)))
    const pq = await toquesPequenos(p)
    ok('toque mínimo no ranking', !pq.length, pq.join())
    await p.screenshot({ path: 'r-agora.png', fullPage: true })

    await botao(p, 'Definitivo').click()
    ok('só encerrados', await ve(p.getByText('Só os jogos encerrados.')))
    ok(
      'definitivo sem provisório nem movimento',
      (await p.getByRole('img', { name: /provis/ }).count()) === 0 &&
        (await p.getByText(/, (sobe|cai) /).count()) === 0 &&
        (await p.getByRole('columnheader', { name: 'Provisórios' }).count()) === 0,
    )
    await botao(p, 'Rodada 20').click()
    ok(
      'rodada',
      (await ve(p.getByText('0 de 10 jogos concluídos'))) &&
        (await ve(p.getByText('até 105 pontos.'))),
    )
    await p.screenshot({ path: 'r-rodada.png', fullPage: true })
    await botao(p, 'Rodada anterior').click()
    ok(
      'outra rodada',
      (await ve(botao(p, 'Rodada 19'))) && p.url().endsWith('?visao=rodada&rodada=19'),
      p.url(),
    )
    await p.reload()
    ok(
      'o endereço guarda a visão',
      (await botao(p, 'Rodada 19').getAttribute('aria-pressed')) === 'true',
    )
    await c.close()
  }),
  caso('pontos no celular', async () => {
    const { c, p, m } = await abrir(360, 780)
    await p.goto(SITE + '/ranking')
    await p.getByRole('link', { name: 'Duda' }).click()
    await p.getByRole('heading', { name: 'Pontos', exact: true }).waitFor()
    ok('foco no título', (await p.evaluate(() => document.activeElement.textContent)) === 'Pontos')
    ok('título da aba', /^Pontos de Duda/.test(await p.title()), await p.title())
    const numeros = (await p.locator('dl').innerText()).replace(/\s+/g, ' ')
    ok('números', numeros === '1º por enquanto 790 pontos 28 exatos 74 certos', numeros)
    ok('quanto é provisório', await ve(p.getByText('20 pontos do total são provisórios.')))
    ok('rodada da vez', await ve(p.getByText('Rodada 20: 20 pontos')))
    ok('explica a rodada', await ve(p.getByText('Parcial, todos os pontos são provisórios')))
    ok(
      'jogos com palpite e placa',
      (await ve(p.getByText('Ao vivo, 2 x 1'))) &&
        (await ve(p.getByText('Intervalo, 0 x 0'))) &&
        (await ve(p.getByText('Interrompido, 1 x 1'))) &&
        (await ve(p.getByText('Sem palpite'))) &&
        (await ve(p.getByRole('img', { name: '15 pontos provisórios' }))),
    )
    ok(
      'os palpites por vir ficam ocultos',
      (await ve(p.getByText('7 jogos ainda não começaram'))) &&
        (await ve(p.getByText('Os palpites ficam ocultos até cada jogo começar.'))) &&
        (await ve(p.getByText('até 105'))) &&
        (await p.getByText('Santos x Bahia').count()) === 0,
    )
    const alternativa = await p
      .getByRole('img', { name: /^Pontos por rodada de Duda/ })
      .getAttribute('aria-label')
    ok(
      'gráfico com alternativa em texto',
      /rodada 1: 35; .*rodada 20: 20, 20 provisórios\.$/.test(alternativa),
      alternativa,
    )
    ok('pontos sem rolagem lateral', !(await rolagemLateral(p)))
    const pq = await toquesPequenos(p)
    ok('toque mínimo nos pontos', !pq.length, pq.join())
    await p.screenshot({ path: 'r-pontos.png', fullPage: true })

    await botao(p, 'Rodada anterior').click()
    ok(
      'rodada completa',
      (await ve(p.getByText('Rodada 19: 30 pontos'))) &&
        (await ve(p.getByText('Completa, todos os pontos são definitivos'))) &&
        (await ve(p.getByText('Terminou 2 x 0, corrigido'))) &&
        (await ve(p.getByRole('img', { name: '15 pontos definitivos' }))) &&
        (await ve(p.getByText('Sem pontos'))),
    )
    await p.getByLabel('Ver pontos de').focus()
    await p.getByLabel('Ver pontos de').selectOption({ label: 'Rafa (você)' })
    ok(
      'troca de pessoa',
      (await ve(p.getByText('4º'))) && /\/ranking\/4\?rodada=19$/.test(p.url()),
      p.url(),
    )
    ok(
      'o foco continua na escolha',
      (await p.evaluate(() => document.activeElement.tagName)) === 'SELECT',
    )
    await botao(p, 'Próxima rodada').click()
    await p.getByRole('link', { name: 'Ver meus palpites' }).waitFor()
    ok(
      'os meus levam a Palpites',
      (await p.getByRole('link', { name: 'Ver meus palpites' }).getAttribute('href')) ===
        '/palpites?rodada=20',
    )
    await p.getByRole('link', { name: 'Voltar' }).click()
    ok('volta ao ranking', await ve(p.getByRole('heading', { name: 'Ranking' })))
    ok('não pede rodada inexistente', !m.pedidos.some((x) => /rodadas\/(0|39)/.test(x)))

    await c.close()
  }),
  caso('voltar sem histórico', async () => {
    const { c, p } = await abrir(360, 780)
    await p.goto(SITE + '/ranking/1')
    await botao(p, 'Rodada anterior').click()
    await p.getByText('Rodada 19: 30 pontos').waitFor()
    await p.getByRole('link', { name: 'Voltar' }).click()
    ok('não sai do site', await ve(p.getByRole('heading', { name: 'Ranking' })), p.url())
    await p.goto(SITE + '/ranking/999')
    ok('pessoa que não existe', await ve(p.getByText('Participante não encontrado')))
    await p.goto(SITE + '/ranking/abc')
    ok('endereço inválido volta ao ranking', await ve(p.getByRole('heading', { name: 'Ranking' })))
    await c.close()
  }),
  caso('38 rodadas', async () => {
    const { c, p } = await abrir(360, 780, novoMundo({ ate: 38, atual: 38 }))
    await p.goto(SITE + '/ranking/4')
    await p.getByText('Rodada 38: 35 pontos').waitFor()
    ok('38 barras cabem', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'r-38.png' })
    await c.close()
  }),
  caso('entre rodadas', async () => {
    const { c, p } = await abrir(360, 780, novoMundo({ ate: 19, atual: 20 }))
    await p.goto(SITE + '/ranking/4')
    ok('abre na última disputada', await ve(p.getByText('Rodada 19: 30 pontos')))
    await c.close()
  }),
  caso('minha posição longe', async () => {
    const { c, p } = await abrir(360, 600, novoMundo({ eu: { id: 12, nome: NOMES[11] } }))
    await p.goto(SITE + '/ranking')
    await botao(p, 'Ver minha posição: 12º').click()
    const dentro = await p.evaluate(() => {
      const e = document.activeElement.getBoundingClientRect()
      return e.top >= 0 && e.bottom <= innerHeight - 66
    })
    ok(
      'leva à minha linha',
      dentro && (await p.evaluate(() => /você/.test(document.activeElement.textContent))),
    )
    ok('nome comprido cabe', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'r-minha.png' })
    await c.close()
  }),
  caso('antes do campeonato', async () => {
    const zerado = (_, rodada) => ({
      ...ranking(novoMundo(), 'definitivo', rodada),
      andamento: andamento(rodada ? 10 : 380, 0, 0),
      linhas: NOMES.map((_, i) =>
        linha(i, {
          posicao: 1,
          posicao_definitiva: 1,
          definitivos: 0,
          provisorios: 0,
          total: 0,
          exatos: 0,
          certos: 0,
          premio_centavos: null,
        }),
      ),
    })
    const { c, p } = await abrir(360, 780, novoMundo({ ranking: zerado, ate: 0, atual: 1 }))
    await p.goto(SITE + '/ranking')
    ok('explica', await ve(p.getByText('O campeonato ainda não começou.')))
    ok('sem posição, e não todos em 1º', (await p.getByText('1º').count()) === 0)
    await p.screenshot({ path: 'r-zerado.png' })
    await p.getByRole('link', { name: 'Duda' }).click()
    ok(
      'pontos sem rodada disputada',
      (await ve(p.getByText('Nenhuma rodada começou ainda.'))) &&
        (await ve(p.getByText('Rodada 1: 0 pontos'))) &&
        (await p.getByText('por enquanto').count()) === 0,
    )
    await c.close()
  }),
  caso('fim do campeonato', async () => {
    let publicado = null
    const fim = (visao, rodada) => ({
      ...ranking(novoMundo(), visao, rodada),
      andamento: andamento(380, 380, 0),
      provisorio: !publicado && visao !== 'definitivo',
      maximo_a_somar: 0,
      bonus_a_disputar: 0,
      homologado_em: publicado,
      linhas: NOMES.map((_, i) =>
        linha(i, {
          provisorios: 0,
          bonus_campeao: i === 0 ? 50 : 0,
          total: 770 - i * 10 + (i === 0 ? 50 : 0),
        }),
      ),
    })
    const { c, p } = await abrir(360, 780, novoMundo({ ranking: fim, ate: 38, atual: 38 }))
    await p.goto(SITE + '/ranking')
    ok(
      'provisório até publicar',
      await ve(p.getByText('provisórias até o resultado ser publicado')),
    )
    ok(
      'bônus do campeão ainda provisório',
      (await ve(p.getByText('Inclui 50 do campeão'))) &&
        (await ve(p.getByRole('img', { name: '50 pontos provisórios' }))),
    )
    publicado = '2027-12-10T20:00:00Z'
    await p.reload()
    ok('publicado', await ve(p.getByText('Resultado final, publicado em 10/12.')))
    ok(
      'uma visão geral só',
      (await ve(botao(p, 'Final'))) &&
        (await botao(p, 'Definitivo').count()) === 0 &&
        (await ve(p.getByText(/^Prêmio R/))) &&
        (await p.getByRole('img', { name: /provis/ }).count()) === 0,
    )
    await p.getByRole('link', { name: 'Duda' }).click()
    ok(
      'pessoa com resultado final',
      (await ve(p.getByText('lugar', { exact: true }))) &&
        (await ve(p.getByText('O total inclui 50 pontos pelo palpite de campeão.'))) &&
        (await p.getByText(/do total são provisórios/).count()) === 0,
    )
    await c.close()
  }),
  caso('falha', async () => {
    const m = novoMundo({ falha: true })
    const { c, p } = await abrir(360, 780, m)
    await p.goto(SITE + '/ranking')
    ok('mostra o erro', await ve(p.getByText('Falha simulada'), 15_000))
    m.falha = false
    await botao(p, 'Tentar de novo').click()
    ok('tentar de novo', await ve(p.getByRole('link', { name: 'Duda' })))
    await c.close()
  }),
  caso('mais', async () => {
    const { c, p } = await abrir(360, 780)
    await p.goto(SITE + '/mais')
    await p.getByRole('link', { name: /Meus pontos/ }).click()
    ok(
      'Meus pontos',
      (await ve(p.getByText('Rodada 20: 20 pontos'))) && p.url().endsWith('/ranking/4'),
      p.url(),
    )
    await c.close()
  }),
  caso('computador', async () => {
    const { c, p } = await abrir(1280, 900)
    await p.goto(SITE + '/ranking')
    ok('meus pontos ao lado', await ve(p.getByRole('heading', { name: 'Rafa, você' })))
    ok(
      'resumo ao lado',
      await ve(p.getByText('760 pontos, 4º lugar por enquanto. 25 exatos, 74 certos.')),
    )
    const colunas = (await p.locator('thead th:visible').allInnerTexts()).join('|')
    ok('colunas', colunas === 'Pos.|Nome|Exatos|Certos|Definitivos|Provisórios|Total', colunas)
    await p.getByText('Ao vivo, 2 x 1').waitFor()
    await p.screenshot({ path: 'r-pc.png', fullPage: true })
    await p.getByRole('link', { name: 'Bia' }).click()
    ok('outra pessoa ao lado', await ve(p.getByRole('heading', { name: 'Bia', exact: true })))
    ok('ranking continua na tela', await ve(p.getByRole('heading', { name: 'Ranking' })))
    ok(
      'foco vai para a pessoa',
      (await p.evaluate(() => document.activeElement.textContent)) === 'Bia',
    )
    await p.locator('[title="Rodada 12: 60 pontos"]').click()
    ok('clicar na barra abre a rodada', await ve(p.getByText('Rodada 12: 60 pontos')))
    await botao(p, 'Rodada 12').click()
    await p.getByRole('heading', { name: 'Rodada 12: 60 pontos' }).waitFor()
    ok('uma escolha de rodada só', (await botao(p, 'Rodada anterior').count()) === 1)
    await p.screenshot({ path: 'r-pc-rodada.png', fullPage: true })
    ok('computador sem rolagem lateral', !(await rolagemLateral(p)))
    await p.setViewportSize({ width: 900, height: 800 })
    await p.waitForTimeout(200)
    ok('900 px sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'r-900.png' })
    await c.close()
  }),
  caso('só organiza', async () => {
    const { c, p } = await abrir(
      1280,
      900,
      novoMundo({ eu: { id: 77, nome: 'Org', perfil: 'admin', participa: false } }),
    )
    await p.goto(SITE + '/ranking')
    ok('começa pelo primeiro', await ve(p.getByRole('heading', { name: 'Duda', exact: true })))
    ok('sem linha própria', (await p.getByText('(você)').count()) === 0)
    await c.close()
  }),
])
await terminar()
