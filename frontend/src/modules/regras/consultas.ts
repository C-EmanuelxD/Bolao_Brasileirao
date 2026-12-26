import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'

export interface Regras {
  /** null: o bolão não dá pontos pelo campeão. */
  bonus_campeao: number | null
}

export function useRegras() {
  return useQuery({
    queryKey: ['regras'],
    queryFn: async () => (await api.get<Regras>('/regras')).data,
  })
}
