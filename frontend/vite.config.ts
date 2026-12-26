import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// O navegador só baixa a fonte do alfabeto usado. Sem internet, basta o do português.
const OUTROS_ALFABETOS = /cyrillic|greek|vietnamese|latin-ext/

/** Gera o sw.js com a lista de arquivos do site, para ele abrir sem internet. */
function siteSemConexao(): Plugin {
  return {
    name: 'site-sem-conexao',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, pacote) {
      const arquivos = Object.keys(pacote)
        .filter((nome) => nome.startsWith('assets/') && !OUTROS_ALFABETOS.test(nome))
        .map((nome) => `/${nome}`)
        .sort()
      const lista = ['/', '/favicon.svg', ...arquivos]
      const modelo = readFileSync(new URL('sw.js', import.meta.url), 'utf8')
      const pagina = readFileSync(new URL('index.html', import.meta.url), 'utf8')
      const versao = createHash('sha256')
        .update(modelo + pagina + lista.join())
        .digest('hex')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: modelo
          .replace('__VERSAO__', versao.slice(0, 12))
          .replace("['__ARQUIVOS__']", JSON.stringify(lista)),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { API_DESTINO = 'http://localhost:8001' } = loadEnv(mode, process.cwd(), 'API_')
  return {
    plugins: [react(), siteSemConexao()],
    // Os dados guardados no aparelho valem só para a versão do site que os guardou.
    define: { 'import.meta.env.VITE_VERSAO': JSON.stringify(new Date().toISOString()) },
    server: {
      // O navegador chama /api no próprio site, como será na Vercel. Assim o cookie de login funciona no Safari.
      proxy: { '/api': API_DESTINO },
      // Os testes geram uma cópia do site aqui dentro. Sem isto, a página aberta recarrega a cada um.
      watch: { ignored: ['**/testes/**'] },
    },
  }
})
