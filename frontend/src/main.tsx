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

const consultas = new QueryClient({
  defaultOptions: {
    queries: {
      // Só vale repetir se o servidor não respondeu ou falhou.
      retry: (tentativas, erro) => tentativas < 2 && (lerErro(erro).status ?? 500) >= 500,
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
