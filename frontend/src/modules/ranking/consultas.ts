import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import type { DetalheDaRodada, PessoaNoRanking, Ranking, Visao } from './tipos'

const MINUTO = 60_000

// Todas começam por "ranking", para um aviso do servidor renovar todas de uma vez.
const CHAVE = 'ranking'

/** O aviso do servidor pode se perder. Com jogo em andamento, a tela também pergunta. */
const intervalo = (emAndamento: boolean | undefined) => (emAndamento ? MINUTO : 10 * MINUTO)

export function consultaDoRanking(visao: Visao, rodada: number | null) {
  const parametros = visao === 'rodada' ? { rodada } : { visao }
  return {
    queryKey: [CHAVE, 'lista', parametros],
    queryFn: async () => (await api.get<Ranking>('/ranking', { params: parametros })).data,
  }
}

export const consultaDaPessoa = (id: number) => ({
  queryKey: [CHAVE, 'pessoa', id],
  queryFn: async () => (await api.get<PessoaNoRanking>(`/ranking/${id}`)).data,
})

/** A rodada só vale na visão "rodada". Enquanto for null, nada é buscado. */
export function useRanking(visao: Visao, rodada: number | null = null) {
  return useQuery({
    ...consultaDoRanking(visao, rodada),
    enabled: visao !== 'rodada' || rodada !== null,
    refetchInterval: ({ state }) => intervalo((state.data?.andamento.em_andamento ?? 0) > 0),
  })
}

export function usePessoaNoRanking(id: number) {
  return useQuery({
    ...consultaDaPessoa(id),
    refetchInterval: ({ state }) => intervalo(state.data?.provisorio),
  })
}

export function useRodadaDaPessoa(id: number, rodada: number) {
  return useQuery({
    queryKey: [CHAVE, 'pessoa', id, rodada],
    queryFn: async () => (await api.get<DetalheDaRodada>(`/ranking/${id}/rodadas/${rodada}`)).data,
    refetchInterval: ({ state }) => intervalo((state.data?.resumo.andamento.em_andamento ?? 0) > 0),
  })
}
