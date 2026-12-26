import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { api } from '../../services/api'
import type { Conferencia, Resultado } from './tipos'

const RESULTADO = ['resultado']
const HOMOLOGACAO = ['homologacao']

// Publicar ou reabrir muda também estas telas.
const DEPENDEM = ['ranking', 'historico', 'pagamentos', 'inscricao', 'premios']

export function useResultado() {
  return useQuery({
    queryKey: RESULTADO,
    queryFn: async () => (await api.get<Resultado>('/resultado')).data,
  })
}

/** Sem campeão escolhido, o servidor usa o 1º da tabela. */
export function useConferencia(campeaoId: number | null) {
  return useQuery({
    queryKey: [...HOMOLOGACAO, campeaoId],
    queryFn: async () =>
      (
        await api.get<Conferencia>('/homologacao', {
          params: campeaoId === null ? undefined : { campeao_id: campeaoId },
        })
      ).data,
    // Ao trocar o campeão, a tela não pisca.
    placeholderData: keepPreviousData,
  })
}

function renovar(consultas: QueryClient) {
  return Promise.all(
    [HOMOLOGACAO, ...DEPENDEM.map((chave) => [chave])].map((queryKey) =>
      consultas.invalidateQueries({ queryKey }),
    ),
  )
}

export function useHomologar() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (dados: { campeao_id: number; codigo: string; motivo?: string }) =>
      (await api.post<Resultado>('/homologacao', dados)).data,
    onSuccess: (resultado) => {
      consultas.setQueryData(RESULTADO, resultado)
      void renovar(consultas)
    },
    // A recusa pode ser porque algo mudou. O botão só volta com a conferência nova.
    onError: () => consultas.invalidateQueries({ queryKey: HOMOLOGACAO }),
  })
}

export function useReabrir() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: (motivo: string) => api.post('/homologacao/reabrir', { motivo }),
    onSuccess: () =>
      Promise.all([consultas.invalidateQueries({ queryKey: RESULTADO }), renovar(consultas)]),
  })
}
