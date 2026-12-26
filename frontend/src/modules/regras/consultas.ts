import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import type { ExemploDePontos, PontosPorFaixa, Regras, RegrasParaSalvar } from './tipos'

const CHAVE = ['regras']
// O que é calculado com as regras.
const DEPENDEM = ['palpites', 'ranking', 'premios', 'pagamentos', 'inscricao']

export const consultaDasRegras = {
  queryKey: CHAVE,
  queryFn: async () => (await api.get<Regras>('/regras')).data,
}

export function useRegras() {
  return useQuery(consultaDasRegras)
}

export function useSalvarRegras() {
  return useMudarRegras((regras: RegrasParaSalvar) => api.put<Regras>('/regras', regras))
}

/** null: sem limite. */
export function useMudarPrazo() {
  return useMudarRegras((rodada: number | null) =>
    api.put<Regras>('/regras/prazo-pagamento', { rodada }),
  )
}

function useMudarRegras<T>(enviar: (dados: T) => Promise<{ data: Regras }>) {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (dados: T) => (await enviar(dados)).data,
    onSuccess: (regras) => {
      consultas.setQueryData(CHAVE, regras)
      for (const chave of DEPENDEM) void consultas.invalidateQueries({ queryKey: [chave] })
    },
    // A recusa pode ser porque o campeonato começou: mostra como está agora.
    onError: () => void consultas.invalidateQueries({ queryKey: CHAVE }),
  })
}

/** Pontos de palpites de exemplo. Não grava nada. */
export function useSimulacao(faixas: PontosPorFaixa | null) {
  return useQuery({
    queryKey: ['simulacao', faixas],
    queryFn: async () => (await api.post<ExemploDePontos[]>('/regras/simular', faixas)).data,
    enabled: faixas !== null,
    // A mesma pontuação dá sempre os mesmos exemplos.
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })
}
