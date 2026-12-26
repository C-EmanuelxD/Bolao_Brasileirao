import type { Faixa } from '../palpites/tipos'
import type { Regras } from './tipos'

interface DescricaoDaFaixa {
  faixa: Faixa
  nome: string
  /** Completa "Você acertou…" e "Você está acertando…". */
  acerto: string
  /** Como a tela de regras explica, com um palpite para um jogo que termina 2 x 1. */
  regra: string
  detalhe: string
  exemplo: [number, number]
  /** Explicação curta para o administrador. */
  resumo?: string
}

/** Da mais difícil à mais fácil. Os pontos vêm sempre das regras do servidor. */
export const FAIXAS: DescricaoDaFaixa[] = [
  {
    faixa: 'placar_exato',
    nome: 'Placar exato',
    acerto: 'o placar',
    regra: 'Acertou o placar',
    detalhe: 'Os dois números iguais',
    exemplo: [2, 1],
  },
  {
    faixa: 'resultado',
    nome: 'Só o resultado',
    acerto: 'o resultado',
    regra: 'Acertou quem venceu',
    detalhe: 'Ou acertou que daria empate',
    exemplo: [3, 0],
    resumo: 'Vencedor ou empate',
  },
]

/** O máximo que um jogo pode dar. null: ainda não se sabe, ou nenhuma faixa está ligada. */
export function maximoPorJogo(regras: Regras | undefined): number | null {
  const pontos = regras ? FAIXAS.flatMap(({ faixa }) => regras[faixa] ?? []) : []
  return pontos.length > 0 ? Math.max(...pontos) : null
}
