import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { api } from '../../services/api'
import type { Clube, Jogo, JogoDetalhe } from '../jogos/tipos'
import type { DadosDaCorrecao, PaginaDoHistorico, Pendencia, Previa } from './tipos'

const POR_PAGINA = 50

export function usePendencias() {
  return useQuery({
    queryKey: ['jogos', 'pendencias'],
    queryFn: async () => (await api.get<Pendencia[]>('/jogos/pendencias')).data,
  })
}

/** Os 380 jogos, para o resumo do painel e os nomes do histórico. */
export function useTodosOsJogos() {
  return useQuery({
    queryKey: ['jogos', 'todos'],
    queryFn: async () => (await api.get<Jogo[]>('/jogos')).data,
  })
}

export function useClubes() {
  return useQuery({
    queryKey: ['clubes'],
    queryFn: async () => (await api.get<Clube[]>('/clubes')).data,
    staleTime: Infinity,
  })
}

/** Como o ranking ficaria. Não grava nada. null: ainda não há o que mostrar. */
export function usePrevia(jogoId: number, dados: DadosDaCorrecao | null) {
  return useQuery({
    // Começa por "ranking" para um gol ou uma regra nova refazerem a conta.
    queryKey: ['ranking', 'previa', jogoId, dados],
    queryFn: async () =>
      (await api.post<Previa>(`/jogos/${jogoId}/correcao/previa`, semVazios(dados))).data,
    enabled: dados !== null,
    placeholderData: keepPreviousData,
  })
}

export function useCorrigirJogo(jogoId: number) {
  return useMudarJogo((dados: DadosDaCorrecao & { motivo: string }) =>
    api.put<JogoDetalhe>(`/jogos/${jogoId}/correcao`, semVazios(dados)),
  )
}

export function useDesfazerCorrecao(jogoId: number) {
  return useMudarJogo((motivo: string) =>
    api.post<JogoDetalhe>(`/jogos/${jogoId}/correcao/desfazer`, { motivo }),
  )
}

const semVazios = (dados: object | null) =>
  Object.fromEntries(Object.entries(dados ?? {}).filter(([, valor]) => valor !== null))

function useMudarJogo<T>(enviar: (dados: T) => Promise<{ data: JogoDetalhe }>) {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (dados: T) => (await enviar(dados)).data,
    onSuccess: (jogo) => consultas.setQueryData(['jogos', 'jogo', String(jogo.id)], jogo),
    // Também na recusa: ela pode ser porque o jogo mudou.
    onSettled: () => {
      for (const chave of ['jogos', 'palpites', 'ranking', 'historico']) {
        void consultas.invalidateQueries({ queryKey: [chave] })
      }
    },
  })
}

/** Da alteração mais nova à mais antiga. Ação vazia: todas. */
export function useHistorico(acao: string, porPagina = POR_PAGINA) {
  return useInfiniteQuery({
    queryKey: ['historico', acao, porPagina],
    queryFn: async ({ pageParam: pagina }) => {
      const params = { pagina, por_pagina: porPagina, ...(acao && { acao }) }
      return (await api.get<PaginaDoHistorico>('/auditoria', { params })).data
    },
    initialPageParam: 1,
    getNextPageParam: ({ total }, _, pagina) =>
      pagina * porPagina < total ? pagina + 1 : undefined,
    // Uma alteração feita entre uma página e outra empurra a última da lista para a seguinte.
    select: ({ pages }) => [
      ...new Map(pages.flatMap(({ itens }) => itens).map((item) => [item.id, item])).values(),
    ],
  })
}
