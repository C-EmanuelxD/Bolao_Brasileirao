import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import type { AcaoDePagamento, Inscricao, Pagamento, Pagamentos, Premios } from './tipos'

const INSCRICAO = ['inscricao']
const PAGAMENTOS = ['pagamentos']

export function useInscricao(ligada = true) {
  return useQuery({
    queryKey: INSCRICAO,
    queryFn: async () => (await api.get<Inscricao>('/inscricao')).data,
    enabled: ligada,
  })
}

/** true: "Já paguei". false: desfaz o aviso. Nenhum dos dois marca como pago. */
export function useAvisarPagamento() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (paguei: boolean) => {
      const enviar = paguei ? api.post<Inscricao> : api.delete<Inscricao>
      return (await enviar('/inscricao/aviso')).data
    },
    onSuccess: (inscricao) => consultas.setQueryData(INSCRICAO, inscricao),
    // A recusa pode ser porque a situação mudou: mostra a de agora.
    onError: () => void consultas.invalidateQueries({ queryKey: INSCRICAO }),
  })
}

export function usePagamentos() {
  return useQuery({
    queryKey: PAGAMENTOS,
    queryFn: async () => (await api.get<Pagamentos>('/pagamentos')).data,
  })
}

export function usePremios() {
  return useQuery({
    queryKey: ['premios'],
    queryFn: async () => (await api.get<Premios>('/premios')).data,
  })
}

export function useMudarPagamento() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, acao }: { id: number; acao: AcaoDePagamento }) =>
      (await api.post<Pagamento>(`/pagamentos/${id}/${acao}`)).data,
    onSuccess: (salvo) => {
      // A pessoa muda de lista na hora. Os totais vêm do servidor.
      consultas.setQueryData<Pagamentos>(PAGAMENTOS, (dados) =>
        dados && {
          ...dados,
          pessoas: dados.pessoas.map((p) => (p.usuario_id === salvo.usuario_id ? salvo : p)),
        },
      )
    },
    onSettled: () => {
      for (const chave of ['pagamentos', 'premios', 'inscricao', 'ranking']) {
        void consultas.invalidateQueries({ queryKey: [chave] })
      }
    },
  })
}
