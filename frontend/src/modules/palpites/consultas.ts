import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { api } from '../../services/api'
import { ULTIMA_RODADA } from '../../shared/rodada'
import type { Clube } from '../jogos/tipos'
import type {
  CampeoesDeTodos,
  MeuCampeao,
  Palpite,
  ResultadoDoCampeao,
  ResultadoDoPalpite,
  RodadaDePalpites,
} from './tipos'

const RODADAS = ['palpites', 'rodada']
const CAMPEAO = ['palpites', 'campeao']
const MINUTO = 60_000

async function buscar<T>(caminho: string, parametros?: object): Promise<T> {
  return (await api.get<T>(caminho, { params: parametros })).data
}

/** Busca de novo assim que o próximo prazo vence: quem fecha o palpite é o servidor. */
function ateOProximoPrazo(dados: RodadaDePalpites | undefined): number {
  if (!dados) return 5 * MINUTO
  const agora = Date.parse(dados.agora)
  const esperas = dados.jogos
    .filter(({ jogo }) => jogo.palpite_aberto && jogo.prazo_palpite)
    .map(({ jogo }) => Date.parse(jogo.prazo_palpite!) - agora + 1500)
  const limite = dados.jogos.some(({ jogo }) => jogo.estado === 'ao_vivo') ? MINUTO : 5 * MINUTO
  return Math.max(1500, Math.min(limite, ...esperas))
}

const consultaDaRodada = (rodada: number | null) => ({
  queryKey: [...RODADAS, rodada ?? 'atual'],
  queryFn: () =>
    buscar<RodadaDePalpites>('/palpites', rodada === null ? undefined : { rodada }),
})

/** Sem número, traz a rodada atual. */
export function useRodadaDePalpites(rodada: number | null) {
  return useQuery({
    ...consultaDaRodada(rodada),
    refetchInterval: (consulta) => ateOProximoPrazo(consulta.state.data),
  })
}

export function useProximasRodadas(rodada: number, quantas: number) {
  const numeros = Array.from({ length: quantas }, (_, i) => rodada + 1 + i)
  return useQueries({
    queries: numeros.filter((n) => n <= ULTIMA_RODADA).map(consultaDaRodada),
  })
}

export async function enviarPalpites(
  palpites: { jogo_id: number; gols_mandante: number; gols_visitante: number; versao: number }[],
): Promise<ResultadoDoPalpite[]> {
  const { data } = await api.put<{ resultados: ResultadoDoPalpite[] }>('/palpites', { palpites })
  return data.resultados
}

/** Mostra o palpite confirmado sem precisar buscar a rodada de novo. */
export function guardarPalpite(
  consultas: QueryClient,
  jogoId: number,
  palpite: Palpite | null,
): void {
  consultas.setQueriesData<RodadaDePalpites>({ queryKey: RODADAS }, (dados) =>
    dados?.jogos.some(({ jogo }) => jogo.id === jogoId)
      ? {
          ...dados,
          jogos: dados.jogos.map((item) => (item.jogo.id === jogoId ? { ...item, palpite } : item)),
        }
      : dados,
  )
}

export function renovarPalpites(consultas: QueryClient): void {
  void consultas.invalidateQueries({ queryKey: ['palpites'] })
}

export function useClubes() {
  return useQuery({
    queryKey: ['jogos', 'clubes'],
    queryFn: () => buscar<Clube[]>('/clubes'),
    staleTime: 60 * MINUTO,
  })
}

export function useMeuCampeao(ligada = true) {
  return useQuery({
    queryKey: [...CAMPEAO, 'meu'],
    queryFn: () => buscar<MeuCampeao>('/palpites/campeao'),
    enabled: ligada,
  })
}

export function useCampeoesDeTodos(ligada: boolean) {
  return useQuery({
    queryKey: [...CAMPEAO, 'todos'],
    queryFn: () => buscar<CampeoesDeTodos>('/palpites/campeao/todos'),
    enabled: ligada,
  })
}

export function useSalvarCampeao() {
  const consultas = useQueryClient()
  return useMutation({
    mutationFn: async (escolha: { clube_id: number; versao: number }) =>
      (await api.put<ResultadoDoCampeao>('/palpites/campeao', escolha)).data,
    onSuccess: ({ situacao, palpite }) => {
      if (situacao === 'confirmado') {
        consultas.setQueryData<MeuCampeao>([...CAMPEAO, 'meu'], (dados) =>
          dados ? { ...dados, palpite } : dados,
        )
      } else {
        void consultas.invalidateQueries({ queryKey: CAMPEAO })
      }
    },
  })
}
