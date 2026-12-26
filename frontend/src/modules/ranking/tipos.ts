import type { Jogo } from '../jogos/tipos'
import type { Faixa, Pessoa, SituacaoPontos } from '../palpites/tipos'

export type Visao = 'agora' | 'definitivo' | 'rodada'

export interface Andamento {
  total: number
  /** Encerrados ou cancelados. */
  concluidos: number
  /** Ao vivo ou interrompidos: valem pontos provisórios. */
  em_andamento: number
  por_comecar: number
  parcial: boolean
}

export interface LinhaDoRanking {
  posicao: number
  /** Sem os pontos provisórios. A diferença mostra quem subiu ou caiu. */
  posicao_definitiva: number
  pessoa: Pessoa
  definitivos: number
  /** Sem o bônus do campeão, que vem à parte. */
  provisorios: number
  bonus_campeao: number
  total: number
  exatos: number
  /** Não inclui os exatos. */
  certos: number
  /** Só para quem receberia prêmio hoje, ou vai receber, com o resultado publicado. */
  premio_centavos: number | null
}

export interface Ranking {
  agora: string
  rodada: number | null
  andamento: Andamento
  /** As posições ainda podem mudar com o que está em andamento. */
  provisorio: boolean
  /** O que cada pessoa ainda pode somar nos jogos por começar, sem o bônus. */
  maximo_a_somar: number
  bonus_a_disputar: number
  /** Quando o resultado final foi publicado. */
  homologado_em: string | null
  linhas: LinhaDoRanking[]
}

export interface RodadaDaPessoa {
  rodada: number
  andamento: Andamento
  definitivos: number
  provisorios: number
  total: number
  exatos: number
  certos: number
  maximo_a_somar: number
}

export interface PessoaNoRanking {
  agora: string
  provisorio: boolean
  geral: LinhaDoRanking
  rodadas: RodadaDaPessoa[]
}

export interface JogoPontuado {
  jogo: Jogo
  palpite: { gols_mandante: number; gols_visitante: number } | null
  /** Palpite de outra pessoa em jogo que não começou. Não se sabe nem se ela palpitou. */
  oculto: boolean
  situacao: SituacaoPontos
  faixa: Faixa | null
  pontos: number | null
}

export interface DetalheDaRodada {
  agora: string
  pessoa: Pessoa
  resumo: RodadaDaPessoa
  jogos: JogoPontuado[]
}
