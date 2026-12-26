import type { Clube, Jogo } from '../jogos/tipos'

export type Faixa = 'placar_exato' | 'resultado'

export type SituacaoPontos = 'definitivo' | 'provisorio' | 'a_disputar' | 'sem_pontos'

export interface Pontuacao {
  situacao_pontos: SituacaoPontos
  /** null: não acertou nenhuma faixa, ou ainda não há placar. */
  faixa: Faixa | null
  /** null: ainda não há pontos. É diferente de zero. */
  pontos: number | null
}

export interface Palpite {
  gols_mandante: number
  gols_visitante: number
  /** Aumenta a cada mudança. Serve para perceber que outro aparelho mudou o palpite. */
  versao: number
}

export interface JogoComPalpite extends Pontuacao {
  jogo: Jogo
  palpite: Palpite | null
}

export interface RodadaDePalpites {
  /** Hora do servidor. */
  agora: string
  rodada: number
  jogos: JogoComPalpite[]
}

export type SituacaoDoEnvio = 'confirmado' | 'recusado' | 'invalido' | 'conflito'

export interface ResultadoDoPalpite {
  jogo_id: number
  situacao: SituacaoDoEnvio
  mensagem: string | null
  /** O que está valendo no servidor. */
  palpite: Palpite | null
}

export interface PalpiteDeCampeao {
  clube: Clube
  versao: number
}

export interface Pessoa {
  id: number
  nome: string
}

export interface PalpiteDePessoa {
  pessoa: Pessoa
  gols_mandante: number
  gols_visitante: number
  faixa: Faixa | null
  pontos: number | null
}

export interface PalpitesDoJogo {
  /** Hora do servidor. */
  agora: string
  jogo: Jogo
  meu_palpite: Palpite | null
  /** Falso até o jogo começar de fato. Até lá, as listas vêm vazias. */
  revelado: boolean
  situacao_pontos: SituacaoPontos
  palpites: PalpiteDePessoa[]
  sem_palpite: Pessoa[]
}

export interface MeuCampeao {
  fecha_em: string | null
  aberto: boolean
  palpite: PalpiteDeCampeao | null
}

export interface ResultadoDoCampeao {
  situacao: SituacaoDoEnvio
  mensagem: string | null
  palpite: PalpiteDeCampeao | null
}

export interface CampeoesDeTodos {
  revelado: boolean
  palpites: { pessoa: Pessoa; clube: Clube }[]
  sem_palpite: Pessoa[]
}
