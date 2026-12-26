import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { api } from '../../services/api'
import { ULTIMA_RODADA } from '../../shared/rodada'
import { emJogo } from '../jogos/situacao'
import type { Clube, Jogo } from '../jogos/tipos'
import type {
  CampeoesDeTodos,
  MeuCampeao,
  Palpite,
  PalpiteDeCampeao,
  PalpitesDoJogo,
  ResultadoDoCampeao,
  ResultadoDoPalpite,
  RodadaDePalpites,
} from './tipos'

const RODADAS = ['palpites', 'rodada']
const JOGO = ['palpites', 'jogo']
const CAMPEAO = ['palpites', 'campeao']
const MINUTO = 60_000

async function buscar<T>(caminho: string, parametros?: object): Promise<T> {
  return (await api.get<T>(caminho, { params: parametros })).data
}

/** Busca de novo assim que o próximo prazo vence: quem fecha o palpite é o servidor. */
function ateOProximoPrazo(dados: { agora: string; jogos: { jogo: Jogo }[] } | undefined): number {
  if (!dados) return 5 * MINUTO
  const agora = Date.parse(dados.agora)
  const esperas = dados.jogos
    .filter(({ jogo }) => jogo.palpite_aberto && jogo.prazo_palpite)
    .map(({ jogo }) => Date.parse(jogo.prazo_palpite!) - agora + 1500)
  const limite = dados.jogos.some(({ jogo }) => emJogo(jogo)) ? MINUTO : 5 * MINUTO
  return Math.max(1500, Math.min(limite, ...esperas))
}

export const consultaDaRodada = (rodada: number | null) => ({
  queryKey: [...RODADAS, rodada ?? 'atual'],
  queryFn: () => buscar<RodadaDePalpites>('/palpites', rodada === null ? undefined : { rodada }),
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

/** Meus palpites de várias rodadas, pelo número do jogo. Um adiado vem de outra rodada. */
export function usePalpitesDasRodadas(rodadas: number[], ligada = true) {
  const consultas = useQueries({
    queries: [...new Set(rodadas)].map((rodada) => ({
      ...consultaDaRodada(rodada),
      enabled: ligada,
      refetchInterval: (consulta: { state: { data?: RodadaDePalpites } }) =>
        ateOProximoPrazo(consulta.state.data),
    })),
  })
  const itens = consultas.flatMap(({ data }) => data?.jogos ?? [])
  return {
    porJogo: new Map(itens.map((item) => [item.jogo.id, item])),
    falhou: consultas.some(({ isError, data }) => isError && !data),
  }
}

/** Os palpites dos outros só vêm depois que o jogo começa. Quem decide é o servidor. */
export function usePalpitesDoJogo(jogoId: number) {
  return useQuery({
    queryKey: [...JOGO, jogoId],
    queryFn: () => buscar<PalpitesDoJogo>(`/jogos/${jogoId}/palpites`),
    refetchInterval: ({ state: { data } }) =>
      ateOProximoPrazo(data && { agora: data.agora, jogos: [{ jogo: data.jogo }] }),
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
  consultas.setQueryData<PalpitesDoJogo>([...JOGO, jogoId], (dados) =>
    dados ? { ...dados, meu_palpite: palpite } : dados,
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

export const consultaDoCampeao = {
  queryKey: [...CAMPEAO, 'meu'],
  queryFn: () => buscar<MeuCampeao>('/palpites/campeao'),
}

export function useMeuCampeao(ligada = true) {
  return useQuery({ ...consultaDoCampeao, enabled: ligada })
}

export async function enviarCampeao(escolha: {
  clube_id: number
  versao: number
}): Promise<ResultadoDoCampeao> {
  return (await api.put<ResultadoDoCampeao>('/palpites/campeao', escolha)).data
}

export function guardarCampeao(consultas: QueryClient, palpite: PalpiteDeCampeao | null): void {
  consultas.setQueryData<MeuCampeao>(consultaDoCampeao.queryKey, (dados) =>
    dados ? { ...dados, palpite } : dados,
  )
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
    mutationFn: enviarCampeao,
    onSuccess: ({ situacao, palpite }) => {
      if (situacao === 'confirmado') {
        guardarCampeao(consultas, palpite)
      } else {
        void consultas.invalidateQueries({ queryKey: CAMPEAO })
      }
    },
  })
}
