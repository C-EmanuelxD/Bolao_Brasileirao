import type { EstadoJogo, Jogo } from '../jogos/tipos'

/** Os estados que se pode escolher. "Atrasado" é calculado pelo servidor. */
export type EstadoDaCorrecao = Exclude<EstadoJogo, 'atrasado'>

export interface DadosDaCorrecao {
  estado: EstadoDaCorrecao
  /** Só nos estados com placar. */
  gols_mandante: number | null
  gols_visitante: number | null
  /** Só em agendado e adiado. Em adiado, null é "data a definir". */
  inicio: string | null
}

export interface Pendencia {
  motivo: 'cancelamento_a_confirmar' | 'divergencia'
  jogo: Jogo
  /** O que a fonte dos resultados diz. */
  fonte: DadosDaCorrecao
}

export interface LinhaDaPrevia {
  pessoa: { id: number; nome: string }
  posicao_atual: number
  posicao: number
  total_atual: number
  total: number
}

export interface Previa {
  /** Quantas pessoas mudam de pontuação. */
  mudam: number
  linhas: LinhaDaPrevia[]
}

type Dados = Record<string, unknown> | null

export interface Registro {
  id: number
  administrador: string
  acao: string
  /** Código do participante, clube ou jogo, conforme a ação. */
  item_id: number | null
  antes: Dados
  depois: Dados
  motivo: string | null
  momento: string
}

export interface PaginaDoHistorico {
  total: number
  itens: Registro[]
}
