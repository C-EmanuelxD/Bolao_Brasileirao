// Abre o site sem internet e envia palpites pendentes com ele fechado (RNF20).
// O vite.config.ts troca as duas linhas abaixo ao gerar o site.
const VERSAO = '__VERSAO__'
const ARQUIVOS = ['__ARQUIVOS__']

const SITE = `bolao-site-${VERSAO}`
const PENDENTES = 'bolao-pendentes'
const ESPERA = 4000

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(SITE)
      .then((cache) => cache.addAll(ARQUIVOS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((nome) => nome.startsWith('bolao-site-') && nome !== SITE)
            .map((nome) => caches.delete(nome)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  const url = new URL(request.url)
  // Os dados nunca passam por aqui: quem os guarda, com o horário, é o próprio site.
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') evento.respondWith(abrirPagina(request))
  else if (ARQUIVOS.includes(url.pathname)) evento.respondWith(abrirArquivo(request, url.pathname))
})

/** Com internet, sempre a versão mais nova. Sem ela, ou se demorar, a guardada. */
async function abrirPagina(request) {
  const guardada = await caches.match('/', { cacheName: SITE })
  const daRede = fetch(request).then((resposta) => {
    if (resposta.status >= 500 && guardada) return guardada
    return resposta
  })
  if (!guardada) return daRede
  const demora = new Promise((pronto) => setTimeout(() => pronto(guardada), ESPERA))
  return Promise.race([daRede.catch(() => guardada), demora])
}

/** O nome de cada arquivo muda com o conteúdo: o guardado nunca está velho. */
async function abrirArquivo(request, caminho) {
  return (await caches.match(caminho, { cacheName: SITE })) ?? fetch(request)
}

self.addEventListener('sync', (evento) => {
  if (evento.tag === 'palpites') evento.waitUntil(enviarPendentes())
})

/** Um erro aqui faz o navegador tentar de novo mais tarde. */
async function enviarPendentes() {
  const janelas = await self.clients.matchAll({ type: 'window' })
  // Com o site à vista, ele mesmo envia e mostra o resultado.
  if (janelas.some(({ visibilityState }) => visibilityState === 'visible')) return
  const caixa = await caches.open(PENDENTES)
  const guardados = await caixa.match('/pendentes')
  if (!guardados) return
  const { usuarioId, palpites, campeao } = await guardados.json()

  const acesso = await chamar('/api/auth/renovar', 'POST')
  // A sessão acabou, ou outra pessoa entrou neste aparelho.
  if (!acesso || acesso.usuario.id !== usuarioId) return
  if (palpites.length > 0) await chamar('/api/palpites', 'PUT', acesso, { palpites })
  if (campeao) await chamar('/api/palpites/campeao', 'PUT', acesso, campeao)
  // Os que ficaram no aparelho são conferidos na próxima abertura: o site mostra o que foi recusado.
  await caixa.delete('/pendentes')
}

/** Devolve null se o servidor recusar. */
async function chamar(caminho, metodo, acesso, dados) {
  const resposta = await fetch(caminho, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      ...(acesso && { authorization: `Bearer ${acesso.token_acesso}` }),
    },
    body: dados && JSON.stringify(dados),
  })
  if (resposta.status >= 500) throw new Error(`Servidor com falha: ${resposta.status}`)
  return resposta.ok ? resposta.json() : null
}
