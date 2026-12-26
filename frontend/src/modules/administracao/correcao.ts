import { dia, hora, paraCampoDeData } from '../../shared/datas'
import { emJogo } from '../jogos/situacao'
import type { EstadoJogo, Jogo } from '../jogos/tipos'
import type { DadosDaCorrecao, EstadoDaCorrecao } from './tipos'

export const ESTADOS: Record<EstadoDaCorrecao, string> = {
  encerrado: 'Encerrado',
  ao_vivo: 'Ao vivo',
  intervalo: 'Intervalo',
  interrompido: 'Interrompido',
  agendado: 'Marcado',
  adiado: 'Adiado',
  cancelado: 'Cancelado',
}

/** O servidor recusa um motivo menor. */
export const MOTIVO_MINIMO = 3

export const temGols = (estado: EstadoJogo) =>
  emJogo({ estado }) || estado === 'encerrado' || estado === 'interrompido'
export const temData = (estado: EstadoJogo) => estado === 'agendado' || estado === 'adiado'

/** O que está na tela. A data fica como o campo escreve. */
export interface Campos {
  estado: EstadoDaCorrecao
  gols: [number, number]
  data: string
}

export function camposDe(jogo: Jogo): Campos {
  let estado: EstadoDaCorrecao = jogo.estado === 'atrasado' ? 'agendado' : jogo.estado
  // A fonte já disse que foi cancelado. Falta só confirmar.
  if (jogo.cancelamento_pendente) estado = 'cancelado'
  return {
    estado,
    gols: [jogo.gols_mandante ?? 0, jogo.gols_visitante ?? 0],
    data: jogo.inicio ? paraCampoDeData(jogo.inicio) : '',
  }
}

/** Só os campos que cabem no estado: o servidor recusa os outros. */
export function lerCampos({ estado, gols, data }: Campos): DadosDaCorrecao {
  return {
    estado,
    gols_mandante: temGols(estado) ? gols[0] : null,
    gols_visitante: temGols(estado) ? gols[1] : null,
    // O horário digitado é o de Brasília, que não tem horário de verão.
    inicio: temData(estado) && data ? `${data}:00-03:00` : null,
  }
}

export function mudou(jogo: Jogo, campos: Campos): boolean {
  if (jogo.cancelamento_pendente) return true
  return JSON.stringify(lerCampos(campos)) !== JSON.stringify(lerCampos(camposDe(jogo)))
}

/** "1 x 1, encerrado", "Adiado, data a definir" ou "Marcado, 30/01 às 16:00". */
export function descreverJogo(dados: {
  estado: EstadoJogo
  gols_mandante: number | null
  gols_visitante: number | null
  inicio: string | null
}): string {
  const { estado, gols_mandante, gols_visitante, inicio } = dados
  const nome = ESTADOS[estado === 'atrasado' ? 'agendado' : estado] ?? estado
  if (gols_mandante !== null && gols_visitante !== null) {
    return `${gols_mandante} x ${gols_visitante}, ${nome.toLowerCase()}`
  }
  if (!temData(estado) && estado !== 'atrasado') return nome
  if (!inicio) return `${nome}, data a definir`
  return `${nome}, ${dia(inicio)} às ${hora(inicio)}`
}
