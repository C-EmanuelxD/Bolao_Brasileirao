import '@fontsource-variable/sofia-sans'
import '@fontsource-variable/sofia-sans-extra-condensed'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import './index.css'
import { ProvedorSessao } from './modules/auth/ProvedorSessao.tsx'
import { lerErro } from './services/api.ts'

// Sem isto, um palpite recém-salvo mostraria o placar antigo por um instante.
notifyManager.setScheduler(queueMicrotask)

const UM_DIA = 24 * 60 * 60 * 1000

const consultas = new QueryClient({
  defaultOptions: {
    // Sem internet, avisa na hora. Uma ação esquecida não pode acontecer sozinha depois.
    mutations: { networkMode: 'always' },
    queries: {
      // Sem conexão, o que saiu da tela ainda pode ser consultado.
      gcTime: UM_DIA,
      // Só vale repetir se o servidor não respondeu ou falhou, e se há rede.
      retry: (tentativas, erro) =>
        tentativas < 2 && navigator.onLine && (lerErro(erro).status ?? 500) >= 500,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={consultas}>
      <BrowserRouter>
        <ProvedorSessao>
          <App />
        </ProvedorSessao>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

// Em desenvolvimento, o site guardado esconderia as mudanças.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Sem ele, o site funciona igual, mas só abre com internet.
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
}
