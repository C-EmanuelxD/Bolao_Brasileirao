import type { ReactNode } from 'react'
import { useAgora } from '../../shared/hooks/useAgora'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useSituacaoDosEnvios } from '../palpites/envio'
import { contarFeitos, podeEditar } from '../palpites/rodada'
import type { JogoComPalpite, RodadaDePalpites } from '../palpites/tipos'
import { DestaqueEstreito } from './DestaqueEstreito'
import { DestaqueLargo } from './DestaqueLargo'
import { porPrazo } from './textos'

interface Props {
  dados: RodadaDePalpites
  /** Quando os dados chegaram, no relógio do aparelho. */
  recebidos: number
  /** Saudação, no celular. */
  alto: ReactNode
}

export interface PropsDoDestaque {
  rodada: number
  /** Todos os jogos da rodada. */
  itens: JogoComPalpite[]
  /** Os que aceitam palpite. Quem fecha antes vem primeiro. */
  editaveis: JogoComPalpite[]
  faltam: number
  /** Hora do servidor. */
  agora: number
}

/** O próximo jogo a fechar, com o palpite ali mesmo. */
export function Destaque({ dados, recebidos, alto }: Props) {
  const { rascunhos } = useSituacaoDosEnvios()
  const agora = useAgora() + Date.parse(dados.agora) - recebidos
  const { total, feitos } = contarFeitos(dados.jogos, rascunhos)
  const props: PropsDoDestaque = {
    rodada: dados.rodada,
    itens: dados.jogos,
    editaveis: porPrazo(dados.jogos.filter((item) => podeEditar(item, rascunhos))),
    faltam: total - feitos,
    agora,
  }
  return useTelaLarga() ? <DestaqueLargo {...props} /> : <DestaqueEstreito {...props} alto={alto} />
}
