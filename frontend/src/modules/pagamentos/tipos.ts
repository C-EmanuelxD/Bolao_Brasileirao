/** "aguardando": a pessoa avisou que pagou, e o administrador ainda não conferiu. */
export type SituacaoDoPagamento = 'pendente' | 'aguardando' | 'nao_encontrado' | 'pago'

/** A inscrição de quem está usando o site. */
export interface Inscricao {
  /** null: a pessoa só organiza. */
  situacao: SituacaoDoPagamento | null
  /** null: o administrador ainda não definiu o valor. */
  inscricao_centavos: number | null
  avisou_em: string | null
  pago_em: string | null
  /** null: sem limite. */
  pagamento_ate: string | null
  pode_avisar: boolean
}

export interface Pagamento {
  usuario_id: number
  situacao: SituacaoDoPagamento
  avisou_em: string | null
  pago_em: string | null
  /** O que a pessoa pagou. null até a confirmação. */
  valor_centavos: number | null
  pode_confirmar: boolean
}

export interface Pagamentos {
  inscricao_centavos: number | null
  pagamento_ate: string | null
  pagos: number
  pendentes: number
  total_pago_centavos: number
  total_pendente_centavos: number | null
  pessoas: Pagamento[]
}

export interface Premios {
  arrecadado_centavos: number
  premios: { lugar: number; percentual: number; valor_centavos: number }[]
}

export type AcaoDePagamento = 'confirmar' | 'recusar' | 'desfazer'
