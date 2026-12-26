import type { Clube, Jogo } from '../jogos/tipos'
import type { Premios } from '../pagamentos/tipos'
import type { Pessoa } from '../palpites/tipos'

export interface LinhaFinal {
  posicao: number
  pessoa: Pessoa
  /** Sem o bônus. O total é a soma dos dois. */
  pontos: number
  bonus_campeao: number
  total: number
  exatos: number
  certos: number
  premio_centavos: number | null
}

/** Antes da publicação, homologado_em é null e o resto vem vazio. */
export interface Resultado {
  homologado_em: string | null
  campeao: Clube | null
  acertaram_campeao: Pessoa[]
  participantes: number
  /** Posições 1 a 3. Com empate, pode haver mais de três pessoas. */
  podio: LinhaFinal[]
  /** Quem não pagou é pulado: pode haver alguém de fora do pódio. */
  premiados: LinhaFinal[]
  /** null: a pessoa só organiza. */
  minha_linha: LinhaFinal | null
}

export type TipoDeBloqueio =
  | 'jogos_nao_importados'
  | 'jogos_repetidos'
  | 'jogos_pendentes'
  | 'cancelamento_a_confirmar'
  | 'encerrado_sem_placar'
  | 'aviso_de_pagamento'
  | 'campeao_indefinido'

export type TipoDeAlerta =
  'inscricoes_pendentes' | 'placar_divergente' | 'jogo_recente' | 'premio_sem_dono'

export interface ItemDaConferencia {
  tipo: TipoDeBloqueio | TipoDeAlerta
  mensagem: string
  /** Quantos jogos ou pessoas. A lista de jogos traz só os primeiros. */
  total: number
  jogos: Jogo[]
  pessoas: Pessoa[]
  valor_centavos?: number | null
}

export interface Conferencia {
  homologado_em: string | null
  pode_homologar: boolean
  /** Volta ao servidor na publicação: se o resultado mudou, ele recusa. */
  codigo: string | null
  jogos_cadastrados: number
  jogos_concluidos: number
  bloqueios: ItemDaConferencia[]
  avisos: ItemDaConferencia[]
  /** O 1º da tabela. null se ela estiver incompleta. */
  campeao_sugerido: Clube | null
  campeao: Clube | null
  exige_motivo: boolean
  acertaram_campeao: Pessoa[]
  linhas: LinhaFinal[]
  premios: Premios
}
