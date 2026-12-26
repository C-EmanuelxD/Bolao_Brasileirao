import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

// Primeira parte da chave das consultas que cada aviso do servidor renova.
const RENOVAR: Record<string, string[]> = {
  jogos_atualizados: ['jogos', 'palpites', 'ranking', 'historico', 'homologacao'],
  regras_atualizadas: [
    ...['regras', 'palpites', 'ranking', 'historico'],
    // A inscrição e a taxa mudam também os pagamentos e os prêmios.
    ...['pagamentos', 'inscricao', 'premios', 'homologacao'],
  ],
  pagamentos_atualizados: [
    ...['pagamentos', 'inscricao', 'premios'],
    ...['ranking', 'historico', 'homologacao'],
  ],
  // Publicar ou reabrir o resultado muda o ranking e o que ainda pode ser alterado.
  resultado_atualizado: [
    ...['resultado', 'homologacao', 'ranking', 'historico'],
    ...['pagamentos', 'inscricao', 'premios'],
  ],
}
// A Vercel corta em 2 minutos o que passa por ela. Lá, esta conexão vai direto ao back-end.
const ENDERECO = (import.meta.env.VITE_EVENTOS_URL as string | undefined) || '/api/eventos'
const TUDO = [...new Set(Object.values(RENOVAR).flat())]

function chavesDoAviso(dados: string): string[] {
  try {
    const { tipo } = JSON.parse(dados) as { tipo?: string }
    return RENOVAR[tipo ?? ''] ?? TUDO
  } catch {
    return TUDO
  }
}

/** Ouve os avisos do servidor e busca de novo o que mudou. */
export function useAvisosDoServidor(): void {
  const consultas = useQueryClient()
  useEffect(() => {
    let canal: EventSource
    let espera: ReturnType<typeof setTimeout> | undefined
    let caiu = false

    const renovar = (chaves: string[]) =>
      chaves.forEach((chave) => void consultas.invalidateQueries({ queryKey: [chave] }))

    function conectar() {
      canal = new EventSource(ENDERECO)
      canal.onmessage = (aviso) => renovar(chavesDoAviso(String(aviso.data)))
      canal.onopen = () => {
        // Avisos enviados durante a queda se perderam.
        if (caiu) renovar(TUDO)
        caiu = false
      }
      canal.onerror = () => {
        caiu = true
        // Em queda de rede o navegador reconecta sozinho. Se o servidor recusar, ele desiste.
        if (canal.readyState === EventSource.CLOSED) espera = setTimeout(conectar, 30_000)
      }
    }

    conectar()
    return () => {
      clearTimeout(espera)
      canal.close()
    }
  }, [consultas])
}
