import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import type { Usuario } from '../../shared/types/acesso'
import { useSessao } from '../auth/sessao'
import type { Convite, ConviteCriado, LinkSenha, MudancasDoParticipante, NovoConvite } from './tipos'

const PARTICIPANTES = ['participantes']
const CONVITES = ['convites']

export function useParticipantes() {
  return useQuery({
    queryKey: PARTICIPANTES,
    queryFn: async () => (await api.get<Usuario[]>('/participantes')).data,
  })
}

export function useMudarParticipante() {
  const consultas = useQueryClient()
  const { usuario: eu, atualizarUsuario } = useSessao()
  return useMutation({
    mutationFn: async ({ id, mudancas }: { id: number; mudancas: MudancasDoParticipante }) =>
      (await api.patch<Usuario>(`/participantes/${id}`, mudancas)).data,
    onSuccess: (salvo) => {
      consultas.setQueryData<Usuario[]>(PARTICIPANTES, (lista) =>
        lista?.map((pessoa) => (pessoa.id === salvo.id ? salvo : pessoa)),
      )
      if (salvo.id === eu?.id) atualizarUsuario(salvo)
      // Quem entra, sai ou deixa de participar muda a lista e os totais de pagamentos.
      for (const chave of ['pagamentos', 'premios', 'inscricao', 'ranking']) {
        void consultas.invalidateQueries({ queryKey: [chave] })
      }
    },
  })
}

// gcTime 0 nas duas ações abaixo: o link dá acesso a uma conta e não pode ficar guardado.

export function useGerarLinkSenha() {
  return useMutation({
    mutationFn: async (id: number) =>
      (await api.post<LinkSenha>(`/participantes/${id}/link-senha`)).data,
    gcTime: 0,
  })
}

export function useCriarConvite() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (convite: NovoConvite) =>
      (await api.post<ConviteCriado>('/convites', convite)).data,
    gcTime: 0,
    onSuccess: () => void consultas.invalidateQueries({ queryKey: CONVITES }),
  })
}

export function useConvites() {
  return useQuery({
    queryKey: CONVITES,
    queryFn: async () => (await api.get<Convite[]>('/convites')).data,
  })
}

export function useCancelarConvite() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`/convites/${id}`),
    onSuccess: () => consultas.invalidateQueries({ queryKey: CONVITES }),
  })
}
