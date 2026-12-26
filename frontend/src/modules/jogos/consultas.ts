import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import type { Jogo, JogoDetalhe, LinhaClassificacao, Rodada, Sincronizacao } from './tipos'

const MINUTO = 60_000
const PERTO_DO_JOGO = 3 * 60 * MINUTO

// Todas as consultas começam por "jogos", para um aviso do servidor renovar todas de uma vez.
const CHAVE = 'jogos'

/** O aviso do servidor pode se perder. Perto de um jogo, a tela também pergunta por conta própria. */
function intervalo(jogos: Jogo[] | undefined): number {
  const perto = jogos?.some(
    ({ estado, inicio }) =>
      estado === 'ao_vivo' ||
      (inicio !== null &&
        estado !== 'encerrado' &&
        estado !== 'cancelado' &&
        Math.abs(Date.parse(inicio) - Date.now()) < PERTO_DO_JOGO),
  )
  return perto ? MINUTO : 10 * MINUTO
}

async function buscar<T>(caminho: string, parametros?: object): Promise<T> {
  const { data } = await api.get<T>(caminho, { params: parametros })
  return data
}

export function useRodadaAtual() {
  return useQuery({
    queryKey: [CHAVE, 'rodada-atual'],
    queryFn: () => buscar<Rodada>('/rodadas/atual'),
    refetchInterval: (consulta) => intervalo(consulta.state.data?.jogos),
  })
}

export function useJogosDaRodada(rodada: number, ligada: boolean) {
  return useQuery({
    queryKey: [CHAVE, 'rodada', rodada],
    queryFn: () => buscar<Jogo[]>('/jogos', { rodada }),
    enabled: ligada,
    refetchInterval: (consulta) => intervalo(consulta.state.data),
  })
}

/** De qualquer rodada: um jogo adiado pode ser disputado muito depois da rodada dele. */
export function useJogosAoVivo() {
  return useQuery({
    queryKey: [CHAVE, 'ao-vivo'],
    queryFn: () => buscar<Jogo[]>('/jogos', { estado: 'ao_vivo' }),
    refetchInterval: (consulta) => (consulta.state.data?.length ? MINUTO : 5 * MINUTO),
  })
}

export function useAdiados() {
  return useQuery({
    queryKey: [CHAVE, 'adiados'],
    queryFn: () => buscar<Jogo[]>('/jogos/adiados'),
  })
}

export function useJogo(id: string) {
  return useQuery({
    queryKey: [CHAVE, 'jogo', id],
    queryFn: () => buscar<JogoDetalhe>(`/jogos/${encodeURIComponent(id)}`),
    refetchInterval: (consulta) =>
      intervalo(consulta.state.data ? [consulta.state.data] : undefined),
  })
}

export function useClassificacao() {
  return useQuery({
    queryKey: [CHAVE, 'classificacao'],
    queryFn: () => buscar<LinhaClassificacao[]>('/classificacao'),
  })
}

export function useSincronizacao() {
  return useQuery({
    queryKey: [CHAVE, 'sincronizacao'],
    queryFn: () => buscar<Sincronizacao>('/sincronizacao'),
    refetchInterval: MINUTO,
  })
}
