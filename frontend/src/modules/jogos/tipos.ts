export type EstadoJogo =
  | 'agendado'
  | 'atrasado'
  | 'ao_vivo'
  | 'intervalo'
  | 'interrompido'
  | 'encerrado'
  | 'adiado'
  | 'cancelado'

export interface Clube {
  id: number
  nome: string
  escudo: string | null
}

export interface Jogo {
  id: number
  rodada: number
  mandante: Clube
  visitante: Clube
  /** null significa "data a definir". */
  inicio: string | null
  /** Pode ser diferente do início, se o jogo atrasar. null: sem data, palpite aberto. */
  prazo_palpite: string | null
  /** Decidido pelo servidor. */
  palpite_aberto: boolean
  estado: EstadoJogo
  periodo: string | null
  minuto: string | null
  gols_mandante: number | null
  gols_visitante: number | null
  estadio: string | null
  foi_adiado: boolean
  cancelamento_pendente: boolean
  /** O administrador mudou o placar ou a situação. */
  corrigido: boolean
  atualizado_em: string
}

export interface MudancaDoJogo {
  inicio_anterior: string | null
  inicio_novo: string | null
  estado_anterior: EstadoJogo
  estado_novo: EstadoJogo
  registrado_em: string
}

export interface JogoDetalhe extends Jogo {
  historico: MudancaDoJogo[]
}

export interface Rodada {
  rodada: number
  jogos: Jogo[]
}

export type Zona =
  | 'libertadores'
  | 'pre_libertadores'
  | 'sul_americana'
  | 'rebaixamento'
  | 'nenhuma'

export interface LinhaClassificacao {
  posicao: number
  clube: Clube
  pontos: number
  jogos: number
  vitorias: number
  empates: number
  derrotas: number
  gols_pro: number
  gols_contra: number
  saldo_gols: number
  /** null: o campeonato não começou, e a ordem ainda não diz nada. */
  zona: Zona | null
  /** Definida pelo administrador, e não pela fonte dos resultados. */
  zona_corrigida: boolean
  atualizado_em: string
}

export interface Sincronizacao {
  ultima_atualizacao: string | null
  ultima_tentativa: string | null
  funcionando: boolean
}
