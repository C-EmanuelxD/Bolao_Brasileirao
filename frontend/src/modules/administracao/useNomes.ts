import type { UseQueryResult } from '@tanstack/react-query'
import { useParticipantes } from '../participantes/consultas'
import { useClubes, useTodosOsJogos } from './consultas'
import type { Nomes } from './alteracoes'

/** Os nomes que o histórico não guarda. Enquanto uma lista não chega, aparece o código. */
export function useNomes(): { nomes: Nomes; prontos: boolean } {
  const pessoas = useParticipantes()
  const clubes = useClubes()
  const jogos = useTodosOsJogos()

  function procurar<T extends { id: number }>(
    consulta: UseQueryResult<T[]>,
    tipo: string,
    nomear: (item: T) => string,
  ) {
    const porId = new Map(consulta.data?.map((item) => [item.id, nomear(item)]))
    return (id: number) => porId.get(id) ?? `${tipo} ${id}`
  }

  return {
    nomes: {
      pessoa: procurar(pessoas, 'participante', ({ nome }) => nome),
      clube: procurar(clubes, 'clube', ({ nome }) => nome),
      jogo: procurar(jogos, 'Jogo', (jogo) => `${jogo.mandante.nome} x ${jogo.visitante.nome}`),
    },
    prontos: !pessoas.isPending && !clubes.isPending && !jogos.isPending,
  }
}
