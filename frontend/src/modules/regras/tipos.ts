import type { Faixa } from '../palpites/tipos'

/** Pontos de cada faixa. null: a faixa está desligada. */
export type PontosPorFaixa = Record<Faixa, number | null>

/** O que o servidor recebe. Vai sempre tudo junto. */
export type RegrasParaSalvar = PontosPorFaixa &
  Pick<
    Regras,
    | 'bonus_campeao'
    | 'inscricao_centavos'
    | 'premio_primeiro'
    | 'premio_segundo'
    | 'premio_terceiro'
    | 'taxa'
  >

export interface ExemploDePontos {
  palpite: [number, number]
  placar: [number, number]
  faixa: Faixa | null
  pontos: number
}

export interface Regras extends PontosPorFaixa {
  /** null: o bolão não dá pontos pelo campeão. */
  bonus_campeao: number | null
  /** null: o administrador ainda não definiu o valor. */
  inscricao_centavos: number | null
  /** Percentuais. Os três somam 100, depois de descontada a taxa. */
  premio_primeiro: number
  premio_segundo: number
  premio_terceiro: number
  taxa: number
  /** null: sem limite. Pode mudar mesmo com as regras travadas. */
  rodada_limite_pagamento: number | null
  pagamento_ate: string | null
  /** null enquanto valem as regras de fábrica. */
  atualizado_em: string | null
  /** As regras travam no primeiro jogo do campeonato. */
  travado: boolean
  trava_em: string | null
}
