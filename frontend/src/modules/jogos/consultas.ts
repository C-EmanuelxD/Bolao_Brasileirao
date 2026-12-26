import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { emJogo } from './situacao'
import type { Jogo, JogoDetalhe, LinhaClassificacao, Rodada, Sincronizacao, Zona } from './tipos'

const MINUTO = 60_000
const PERTO_DO_JOGO = 3 * 60 * MINUTO

// Todas as consultas começam por "jogos", para um aviso do servidor renovar todas de uma vez.
const CHAVE = 'jogos'

/** O aviso do servidor pode se perder. Perto de um jogo, a tela também pergunta por conta própria. */
function intervalo(jogos: Jogo[] | undefined): number {
  const perto = jogos?.some(
    ({ estado, inicio }) =>
      emJogo({ estado }) ||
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

export const consultaDaRodadaAtual = {
  queryKey: [CHAVE, 'rodada-atual'],
  queryFn: () => buscar<Rodada>('/rodadas/atual'),
}

export function useRodadaAtual() {
  return useQuery({
    ...consultaDaRodadaAtual,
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

/** Inclui o intervalo. De qualquer rodada: um jogo adiado pode ser disputado muito depois da rodada dele. */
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

export function useJogo(id: string, ligada = true) {
  return useQuery({
    queryKey: [CHAVE, 'jogo', id],
    queryFn: () => buscar<JogoDetalhe>(`/jogos/${encodeURIComponent(id)}`),
    enabled: ligada,
    refetchInterval: (consulta) =>
      intervalo(consulta.state.data ? [consulta.state.data] : undefined),
  })
}

export const consultaDaClassificacao = {
  queryKey: [CHAVE, 'classificacao'],
  queryFn: () => buscar<LinhaClassificacao[]>('/classificacao'),
}

export function useClassificacao() {
  return useQuery(consultaDaClassificacao)
}

export function useCorrigirZona() {
  const consultas = useQueryClient()
  return useMutation({
    /** Zona null: volta a valer a que vem com a tabela. */
    mutationFn: ({ clubeId, zona }: { clubeId: number; zona: Zona | null }) =>
      api.patch(`/clubes/${clubeId}/zona`, { zona }),
    onSuccess: () => consultas.invalidateQueries({ queryKey: [CHAVE, 'classificacao'] }),
  })
}

export function useSincronizacao() {
  return useQuery({
    queryKey: [CHAVE, 'sincronizacao'],
    queryFn: () => buscar<Sincronizacao>('/sincronizacao'),
    refetchInterval: MINUTO,
  })
}
