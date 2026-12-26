// Jogos e classificação, com respostas simuladas e horário fixo.
import {
  SITE,
  caso,
  nav,
  ok,
  rolagemLateral,
  terminar,
  toquesPequenos,
  ve as veLocalizador,
  vigiar,
} from './comum.mjs'

const AGORA = '2027-02-03T22:00:00Z' // quarta, 19h em Brasília
const nomes = [
  'Flamengo',
  'Vila Nova',
  'Cruzeiro',
  'Vitória',
  'Bahia',
  'São Paulo',
  'Fortaleza',
  'Palmeiras',
  'Santos',
  'Athletico-PR',
  'Juventude',
  'Atlético-MG',
  'Bragantino',
  'Grêmio',
  'Coritiba',
  'Novorizontino',
  'Mirassol',
  'Fluminense',
  'Wolverhampton Wanderers',
  'Brighton & Hove Albion',
]
const clube = (i) => ({ id: i + 1, nome: nomes[i], escudo: null })
let n = 0
const jogo = (rodada, a, b, inicio, estado, m = {}) => ({
  id: ++n,
  rodada,
  mandante: clube(a),
  visitante: clube(b),
  inicio,
  estado,
  periodo: null,
  minuto: null,
  gols_mandante: null,
  gols_visitante: null,
  estadio: 'Maracanã',
  foi_adiado: false,
  cancelamento_pendente: false,
  corrigido: false,
  prazo_palpite: inicio,
  palpite_aberto: ['agendado', 'adiado'].includes(estado),
  atualizado_em: AGORA,
  ...m,
})
const g = (a, b) => ({ gols_mandante: a, gols_visitante: b })
const novoMundo = () => {
  n = 0
  const r2 = [
    jogo(2, 0, 1, '2027-02-03T21:00:00Z', 'ao_vivo', { minuto: '58', ...g(2, 1) }),
    jogo(2, 2, 3, '2027-02-03T21:00:00Z', 'intervalo', { minuto: '45+', ...g(0, 0) }),
    jogo(2, 4, 5, '2027-02-03T21:30:00Z', 'atrasado'),
    jogo(2, 6, 7, '2027-02-04T01:30:00Z', 'agendado'), // 22h30 de hoje em Brasília, já dia 4 em UTC
    jogo(2, 8, 9, '2027-02-04T22:00:00Z', 'agendado'),
    jogo(2, 18, 19, '2027-02-06T19:00:00Z', 'agendado', { cancelamento_pendente: true }),
    jogo(2, 10, 11, '2027-02-02T23:00:00Z', 'encerrado', { corrigido: true, ...g(1, 2) }),
    jogo(2, 12, 13, '2027-02-02T23:00:00Z', 'interrompido', { minuto: '31', ...g(1, 0) }),
    jogo(2, 14, 15, '2027-02-02T23:00:00Z', 'cancelado'),
    jogo(2, 16, 17, null, 'adiado', { foi_adiado: true }),
  ]
  const r1 = [
    jogo(1, 0, 2, '2027-02-03T21:15:00Z', 'ao_vivo', {
      minuto: '45+2',
      foi_adiado: true,
      ...g(3, 3),
    }),
    jogo(1, 1, 3, '2027-03-10T23:00:00Z', 'agendado', { foi_adiado: true }),
    jogo(1, 5, 4, '2027-01-27T22:00:00Z', 'encerrado', g(1, 0)),
  ]
  return {
    r1,
    r2,
    sinc: {
      ultima_atualizacao: '2027-02-03T21:59:00Z',
      ultima_tentativa: '2027-02-03T21:59:00Z',
      funcionando: true,
    },
    pedidos: [],
    zonas: {},
    sse: 0,
    logado: true,
  }
}
const usuario = {
  id: 1,
  nome: 'Duda',
  email: 'duda@exemplo.com',
  perfil: 'participante',
  ativo: true,
  criado_em: AGORA,
}
// Meus palpites, pelo número do jogo.
const MEUS = {
  1: [2, 1],
  2: [1, 0],
  5: [1, 1],
  7: [1, 2],
  8: [2, 1],
  9: [2, 0],
  11: [1, 1],
  12: [1, 1],
}
/** Conta de pontos simplificada: placar exato e só o resultado. */
function avaliar(x, meu) {
  const situacao_pontos =
    { encerrado: 'definitivo', cancelado: 'sem_pontos', ao_vivo: 'provisorio', intervalo: 'provisorio' }[
      x.estado
    ] ??
    (x.estado === 'interrompido' ? 'provisorio' : 'a_disputar')
  if (x.gols_mandante === null) return { situacao_pontos, faixa: null, pontos: null }
  if (!meu) return { situacao_pontos, faixa: null, pontos: 0 }
  const [a, b] = meu
  if (a === x.gols_mandante && b === x.gols_visitante)
    return { situacao_pontos, faixa: 'placar_exato', pontos: 15 }
  if (Math.sign(a - b) === Math.sign(x.gols_mandante - x.gols_visitante))
    return { situacao_pontos, faixa: 'resultado', pontos: 5 }
  return { situacao_pontos, faixa: null, pontos: 0 }
}
const palpite = (gols) =>
  gols && { gols_mandante: gols[0], gols_visitante: gols[1], versao: 1, atualizado_em: AGORA }
const REGRAS = {
  placar_exato: 15,
  resultado: 5,
  bonus_campeao: 50,
}
const ZONAS = (i) =>
  i < 4
    ? 'libertadores'
    : i < 5
      ? 'pre_libertadores'
      : i < 11
        ? 'sul_americana'
        : i > 15
          ? 'rebaixamento'
          : 'nenhuma'
async function abrir(w, h, mundo = novoMundo()) {
  const c = await nav.newContext({
    viewport: { width: w, height: h },
    locale: 'en-US',
    timezoneId: 'Asia/Tokyo',
  })
  c.setDefaultTimeout(6000)
  c.setDefaultNavigationTimeout(20_000)
  const p = await c.newPage()
  await p.clock.setFixedTime(new Date(AGORA))
  vigiar(p)
  await p.route('**/api/**', (r) => {
    const u = new URL(r.request().url()),
      q = u.pathname.replace('/api', ''),
      j = (json, status = 200) => r.fulfill({ status, json })
    if (q !== '/eventos') mundo.pedidos.push(q + u.search)
    const todos = [...mundo.r1, ...mundo.r2]
    if (q === '/auth/renovar')
      return mundo.logado
        ? j({
            token_acesso: 't',
            tipo: 'Bearer',
            expira_em_segundos: 900,
            usuario: { ...usuario, ...mundo.eu },
          })
        : j({ detail: 'Sessão encerrada. Entre novamente.' }, 401)
    if (q === '/auth/login') {
      mundo.logado = true
      return j({ token_acesso: 't', tipo: 'Bearer', expira_em_segundos: 900, usuario })
    }
    if (q === '/auth/sair') {
      mundo.logado = false
      return r.fulfill({ status: 204 })
    }
    if (q === '/eventos') {
      mundo.sse++
      const m = mundo.aviso
      mundo.aviso = false
      return r.fulfill({
        contentType: 'text/event-stream',
        body: 'retry: 700\n\n' + (m ? 'data: {"tipo":"jogos_atualizados"}\n\n' : ': ping\n\n'),
      })
    }
    if (mundo.fora) return j({ detail: 'Falha' }, 404)
    if (q === '/rodadas/atual')
      return j({ rodada: 2, total_jogos: 10, jogos_concluidos: 2, parcial: true, jogos: mundo.r2 })
    if (q === '/jogos/adiados')
      return j(todos.filter((x) => x.foi_adiado && ['adiado', 'agendado'].includes(x.estado)))
    if (q === '/jogos') {
      const rd = u.searchParams.get('rodada'),
        e = u.searchParams.get('estado')
      return j(todos.filter((x) => (!rd || x.rodada == rd) && (!e || x.estado === e || (e === 'ao_vivo' && x.estado === 'intervalo'))))
    }
    if (q === '/regras') return j(REGRAS)
    if (q === '/palpites/campeao')
      return j({ fecha_em: AGORA, aberto: false, palpite: { clube: clube(2), versao: 1 } })
    if (q === '/palpites') {
      const rd = u.searchParams.get('rodada') ?? 2
      if (mundo.semPalpites) return j({ detail: 'Falha' }, 404)
      return j({
        agora: AGORA,
        rodada: +rd,
        jogos: todos
          .filter((x) => x.rodada == rd)
          .map((x) => ({
            jogo: x,
            palpite: palpite(MEUS[x.id]) ?? null,
            ...avaliar(x, MEUS[x.id]),
          })),
      })
    }
    const doJogo = todos.find((x) => q === `/jogos/${x.id}/palpites`)
    if (doJogo) {
      const revelado = doJogo.gols_mandante !== null
      const outros = [
        [9, 'Bia', [2, 1]],
        [2, 'Cida', [3, 0]],
        [1, 'Duda', MEUS[doJogo.id]],
        [3, 'Gui', [0, 2]],
      ].filter(([, , gols]) => gols)
      return j({
        agora: AGORA,
        jogo: doJogo,
        meu_palpite: palpite(MEUS[doJogo.id]) ?? null,
        revelado,
        situacao_pontos: avaliar(doJogo).situacao_pontos,
        palpites: revelado
          ? outros.map(([id, nome, gols]) => {
              const { faixa, pontos } = avaliar(doJogo, gols)
              return { pessoa: { id, nome }, ...palpite(gols), faixa, pontos }
            })
          : [],
        sem_palpite: revelado ? [{ id: 4, nome: 'Wagner' }] : [],
      })
    }
    if (q.startsWith('/clubes/')) {
      mundo.zonas[q.split('/')[2]] = r.request().postDataJSON().zona
      return r.fulfill({ status: 204 })
    }
    if (q === '/sincronizacao') return j(mundo.sinc)
    if (q === '/classificacao')
      return j(
        mundo.semTabela
          ? []
          : nomes.map((_, i) => ({
              posicao: i + 1,
              clube: clube(i),
              pontos: 60 - i * 3,
              jogos: 20,
              vitorias: 15 - (i >> 1),
              empates: 2,
              derrotas: 3,
              gols_pro: 30,
              gols_contra: 20 + i,
              saldo_gols: 10 - i,
              zona: mundo.semZonas ? null : (mundo.zonas[i + 1] ?? ZONAS(i)),
              zona_corrigida: Boolean(mundo.zonas[i + 1]),
              atualizado_em: '2027-02-02T01:00:00Z',
            })),
      )
    const x = todos.find((x) => q === '/jogos/' + x.id)
    if (!x) return j({ detail: 'Jogo não encontrado' }, 404)
    return j({
      ...x,
      historico: x.foi_adiado
        ? [
            {
              inicio_anterior: '2027-02-02T23:00:00Z',
              inicio_novo: null,
              estado_anterior: 'agendado',
              estado_novo: 'adiado',
              registrado_em: '2027-02-01T12:00:00Z',
            },
            {
              inicio_anterior: null,
              inicio_novo: null,
              estado_anterior: 'agendado',
              estado_novo: 'ao_vivo',
              registrado_em: AGORA,
            },
          ]
        : [],
    })
  })
  return { c, p, mundo }
}
/** `alvo` é um texto ou um localizador. */
const ve = (p, alvo) => veLocalizador(typeof alvo === 'string' ? p.getByText(alvo) : alvo)
const secao = (p, t) =>
  p.locator('section', { has: p.getByRole('heading', { name: t, exact: true }) })

await Promise.all([
  caso('celular', async () => {
    const { c, p, mundo } = await abrir(360, 780)
    await p.goto(SITE + '/')
    await p.waitForURL('**/inicio')
    await p.getByRole('link', { name: 'Jogos', exact: true }).click()
    ok('do Início aos jogos', (await ve(p, 'Rodada 2')) && p.url() === SITE + '/jogos', p.url())
    await secao(p, 'Ao vivo').waitFor()
    await p.waitForTimeout(500)
    const t = await p.locator('section h2').allTextContents()
    ok(
      'ordem das seções',
      t.join('|') ===
        'Ao vivo|Interrompidos|Atrasados|Hoje|Amanhã|Sábado, 06/02|Encerrados|Cancelados|Jogos adiados',
      t.join('|'),
    )
    const av = await secao(p, 'Ao vivo').innerText()
    ok('minutos', /58 min/.test(av) && /Intervalo/.test(av) && /45\+2 min/.test(av), av)
    ok('adiado de outra rodada ao vivo', /Rodada 1/.test(av))
    ok('horário de Brasília (aparelho em Tóquio)', /22:30/.test(await secao(p, 'Hoje').innerText()))
    const ad = await secao(p, 'Jogos adiados').innerText()
    ok(
      'adiados de todas as rodadas',
      /Data a definir/.test(ad) && /10\/03\s*20:00/.test(ad) && /Rodada 1/.test(ad),
      ad,
    )
    ok('andamento', await ve(p, 'Parcial: 2 de 10 jogos. Atualizado às 18:59'))
    const linha = (id) => p.locator(`a[href="/jogos/${id}"]`)
    const selo = (id, nome) => ve(p, linha(id).getByRole('img', { name: nome, exact: true }))
    ok(
      'palpite e pontos provisórios ao vivo',
      (await ve(p, linha(1).getByText('Palpite 2 x 1'))) &&
        (await selo(1, '15 pontos provisórios')) &&
        (await selo(2, '0 pontos provisórios')),
    )
    ok(
      'adiado de outra rodada usa o palpite de origem',
      (await selo(11, '5 pontos provisórios')) &&
        (await ve(p, linha(12).getByText('Palpite 1 x 1'))) &&
        (await ve(p, linha(12).getByText('até 15'))),
    )
    ok('encerrado é definitivo', await selo(7, '15 pontos definitivos'))
    ok('interrompido é provisório', await selo(8, '5 pontos provisórios'))
    ok('cancelado sem pontos', await ve(p, linha(9).getByText('Sem pontos')))
    const cor = (id) =>
      linha(id)
        .getByText('Sem palpite')
        .evaluate((e) => getComputedStyle(e).color)
    ok(
      'sem palpite só alerta se der tempo',
      (await cor(4)) === 'rgb(163, 59, 0)' && (await cor(3)) !== 'rgb(163, 59, 0)',
      `${await cor(4)} ${await cor(3)}`,
    )
    ok('atrasado sem palpite não promete pontos', (await linha(3).getByText('até').count()) === 0)
    ok(
      'o que falta disputar',
      (await ve(p, '5 jogos ainda não começaram')) && (await ve(p, 'até 60')),
    )
    ok('corrigido', await ve(p, linha(7).getByText('Corrigido')))
    ok('sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'j-celular.png', fullPage: true })
    const pq = await toquesPequenos(p)
    ok('toque mínimo 44', !pq.length, pq.join())
    mundo.r2[0].gols_mandante = 4
    mundo.aviso = true
    ok(
      'placar muda pelo aviso, sem recarregar',
      await ve(p, secao(p, 'Ao vivo').getByText('4', { exact: true })),
    )
    ok('os pontos mudam junto', await selo(1, '5 pontos provisórios'))
    await p.getByRole('button', { name: 'Rodada anterior' }).click()
    ok('rodada 1', (await ve(p, 'Parcial: 1 de 3 jogos')) && p.url().endsWith('?rodada=1'), p.url())
    await p.getByRole('button', { name: 'Rodada anterior' }).click({ force: true })
    ok('não passa da rodada 1', p.url().endsWith('?rodada=1'))
    await p.getByRole('button', { name: 'Próxima rodada' }).click()
    await p.waitForTimeout(200)
    ok('volta à atual sem parâmetro', p.url() === SITE + '/jogos', p.url())
    await p.goto(SITE + '/jogos?rodada=30')
    ok('rodada sem jogos (só adiados)', await ve(p, 'Jogos adiados'))
    await p.goto(SITE + '/jogos?rodada=99')
    ok('rodada inválida cai na atual', await ve(p, 'Parcial: 2 de 10'))
    await p.waitForTimeout(400)
    const l = secao(p, 'Jogos adiados').getByRole('link').first()
    await l.scrollIntoViewIfNeeded()
    const y = await p.evaluate(() => scrollY)
    await l.click()
    ok('detalhe com histórico', await ve(p, 'Adiado: era 02/02, às 20:00, agora data a definir.'))
    ok('abre no topo', await p.evaluate(() => scrollY === 0))
    await p.screenshot({ path: 'j-adiado.png' })
    await p.getByRole('link', { name: 'Voltar' }).click()
    await secao(p, 'Jogos adiados').waitFor()
    await p.waitForTimeout(400)
    const y2 = await p.evaluate(() => scrollY)
    ok('voltar mantém a posição', Math.abs(y - y2) < 5, `${y} ${y2}`)
    await p.goto(SITE + '/jogos/1')
    ok('detalhe ao vivo', await ve(p, 'Ao vivo, 58 min'))
    ok(
      'detalhe: acertando o resultado',
      (await ve(p, 'Você está acertando o resultado')) &&
        (await ve(p, '5 pontos provisórios, até o jogo acabar')),
    )
    ok(
      'todos por faixa, com quem não palpitou',
      (await ve(p, p.getByRole('heading', { name: 'Só o resultado' }))) &&
        (await ve(p, p.getByRole('heading', { name: 'Errando' }))) &&
        (await ve(p, 'Não palpitou')) &&
        (await p.getByRole('heading', { name: 'Placar exato' }).count()) === 0,
    )
    const nomesNoGrupo = await p.locator('main ul').first().locator('li').allInnerTexts()
    ok('eu primeiro no grupo', /^Você/.test(nomesNoGrupo[0]), nomesNoGrupo.join('|'))
    await p.screenshot({ path: 'j-detalhe.png', fullPage: true })
    ok('detalhe sem rolagem lateral', !(await rolagemLateral(p)))
    await p.goto(SITE + '/jogos/7')
    ok(
      'detalhe definitivo e corrigido',
      (await ve(p, 'Você cravou o placar')) &&
        (await ve(p, '15 pontos definitivos')) &&
        (await ve(p, 'Placar corrigido pelo administrador.')),
    )
    await p.goto(SITE + '/jogos/5')
    ok(
      'antes do jogo, os outros ficam ocultos',
      (await ve(p, 'Os dos outros aparecem quando o jogo começar.')) &&
        (await ve(p, 'Pode mudar até 04/02, às 19:00.')) &&
        (await p.getByText('Bia').count()) === 0,
    )
    await p.screenshot({ path: 'j-antes.png', fullPage: true })
    await p.goto(SITE + '/jogos/4')
    await p.getByRole('link', { name: 'Palpitar' }).click()
    ok('sem palpite leva a Palpites', p.url().endsWith('/palpites?rodada=2'), p.url())
    ok(
      'palpites avisa do adiado de outra rodada',
      (await ve(p, 'O palpite foi reaberto e vale para a rodada de origem.')) &&
        (await ve(p, 'Rodada 1, quarta, 10/03, às 20:00')),
    )
    await p.screenshot({ path: 'j-palpites-adiado.png' })
    await p.getByRole('link', { name: /Vila Nova x Vitória/ }).click()
    ok(
      'atalho leva à rodada de origem',
      p.url().endsWith('/palpites?rodada=1') &&
        (await ve(p, p.locator('#palpite-12'))) &&
        (await p.getByRole('heading', { name: 'Jogos adiados' }).count()) === 0,
      p.url(),
    )
    await p.goto(SITE + '/jogos/9')
    ok('cancelado: não conta', await ve(p, 'Seu palpite não conta'))
    await p.goto(SITE + '/jogos/999')
    ok('jogo inexistente', await ve(p, 'Jogo não encontrado'))
    await p.goto(SITE + '/classificacao')
    ok(
      'classificação',
      (await ve(p, 'Wolverhampton Wanderers')) && (await p.locator('tbody tr').count()) === 20,
    )
    ok('classificação sem rolagem lateral', !(await rolagemLateral(p)))
    ok(
      'zonas com nome, não só cor',
      (await ve(p, p.getByRole('cell', { name: /^1 ?, Libertadores$/ }))) &&
        (await ve(p, p.getByRole('cell', { name: /^17 ?, Rebaixamento$/ }))) &&
        (await ve(p, p.getByRole('cell', { name: '12', exact: true }))),
    )
    ok(
      'campeão em destaque, com o bônus das regras',
      await ve(p, 'Em destaque, seu palpite de campeão: Cruzeiro. Vale 50 pontos'),
    )
    ok('participante não corrige zona', (await p.getByText('Corrigir zona').count()) === 0)
    await p.screenshot({ path: 'j-tabela.png', fullPage: true })
    await p.getByRole('link', { name: 'Mais' }).click()
    await p.getByRole('button', { name: 'Sair' }).click()
    ok('sair', await ve(p, 'Esqueci a senha'))
    await c.close()
  }),
  caso('volta para o link', async () => {
    const m = novoMundo()
    m.logado = false
    const { c, p } = await abrir(360, 780, m)
    await p.goto(SITE + '/jogos?rodada=1')
    await p.getByLabel('E-mail').fill('a@b.com')
    await p.getByLabel('Senha', { exact: true }).fill('x')
    await p.keyboard.press('Enter')
    ok(
      'login volta à rodada pedida',
      (await ve(p, 'Parcial: 1 de 3')) && p.url().endsWith('/jogos?rodada=1'),
      p.url(),
    )
    await c.close()
  }),
  caso('só organiza', async () => {
    const m = novoMundo()
    m.eu = { perfil: 'admin', participa: false }
    const { c, p } = await abrir(390, 800, m)
    await p.goto(SITE + '/jogos')
    await secao(p, 'Ao vivo').waitFor()
    await p.waitForTimeout(400)
    ok(
      'jogos sem palpite nem placa',
      (await p.getByText(/palpite/i).count()) === 1 && !m.pedidos.some((x) => /palpites/.test(x)),
      m.pedidos.join(),
    )
    await p.goto(SITE + '/jogos/1')
    ok(
      'vê os palpites dos outros, sem o próprio',
      (await ve(p, 'Bia')) && (await p.getByLabel('Seu palpite').count()) === 0,
    )
    await p.goto(SITE + '/classificacao')
    await p.getByRole('button', { name: 'Corrigir zona' }).click()
    await p.getByLabel('Clube').selectOption({ label: '12º Atlético-MG' })
    await p.getByLabel('Zona', { exact: true }).selectOption('sul_americana')
    await p.screenshot({ path: 'j-zona.png' })
    await p.getByRole('button', { name: 'Salvar zona' }).click()
    ok(
      'administrador corrige a zona',
      (await ve(p, 'Zona salva: Atlético-MG')) &&
        (await ve(p, p.getByRole('cell', { name: /^12 ?, Sul-Americana$/ }))),
    )
    await p.getByRole('button', { name: 'Corrigir zona' }).click()
    await p.getByLabel('Clube').selectOption({ label: '12º Atlético-MG' })
    ok(
      'mostra a correção atual',
      (await p.getByLabel('Zona', { exact: true }).inputValue()) === 'sul_americana',
    )
    await p.getByLabel('Zona', { exact: true }).selectOption('fonte')
    await p.getByRole('button', { name: 'Salvar zona' }).click()
    // Outras colunas também têm um 12: confere a primeira célula da linha.
    const posicao = p.locator('tbody tr').nth(11).locator('td').first()
    ok(
      'volta à da tabela',
      await ve(p, posicao.and(p.getByRole('cell', { name: '12', exact: true }))),
    )
    ok('envia nulo para desfazer', m.zonas[12] === null)
    await c.close()
  }),
  caso('sem palpites nem zonas', async () => {
    const m = novoMundo()
    m.semPalpites = m.semZonas = true
    const { c, p } = await abrir(390, 800, m)
    await p.goto(SITE + '/jogos')
    ok(
      'jogos continuam se os palpites falharem',
      (await ve(p, 'Não deu para carregar todos os seus palpites')) &&
        (await ve(p, secao(p, 'Ao vivo'))),
    )
    await p.goto(SITE + '/classificacao')
    await p.locator('tbody tr').first().waitFor()
    ok('antes do campeonato, sem legenda', (await p.getByText('Libertadores').count()) === 0)
    await c.close()
  }),
  caso('parados', async () => {
    const m = novoMundo()
    m.sinc.ultima_atualizacao = '2027-02-03T21:40:00Z'
    m.semTabela = true
    const { c, p } = await abrir(390, 780, m)
    await p.goto(SITE + '/jogos')
    ok('avisa placares parados', await ve(p, 'foi às 18:40'))
    await p.screenshot({ path: 'j-parados.png' })
    await p.goto(SITE + '/classificacao')
    ok('sem classificação', await ve(p, 'ainda não saiu'))
    m.fora = true
    await p.goto(SITE + '/jogos')
    ok('erro com tentar de novo', await ve(p, 'Tentar de novo'))
    await c.close()
  }),
  caso('computador', async () => {
    const { c, p } = await abrir(1280, 900)
    await p.goto(SITE + '/jogos')
    ok('classificação ao lado', await ve(p, 'Classificação do Brasileirão'))
    await p.locator('tbody tr').first().waitFor()
    await p.waitForTimeout(500)
    ok('pc sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'j-pc.png', fullPage: true })
    await p.setViewportSize({ width: 900, height: 800 })
    await p.waitForTimeout(200)
    ok('900 px sem rolagem lateral', !(await rolagemLateral(p)))
    await p.screenshot({ path: 'j-900.png' })
    await p.setViewportSize({ width: 1280, height: 900 })
    await p.goto(SITE + '/jogos/1')
    ok('pc: detalhe', await ve(p, 'Você está cravando o placar'))
    await p.waitForTimeout(200)
    await p.screenshot({ path: 'j-pc-detalhe.png', fullPage: true })
    await c.close()
  }),
])
await terminar()
