import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { API_DESTINO = 'http://localhost:8001' } = loadEnv(mode, process.cwd(), 'API_')
  return {
    plugins: [react()],
    server: {
      // O navegador chama /api no próprio site, como será na Vercel. Assim o cookie de login funciona no Safari.
      proxy: { '/api': API_DESTINO },
    },
  }
})
