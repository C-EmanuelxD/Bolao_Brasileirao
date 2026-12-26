import { chaveDoDia, dia, hora, nomeDoDia } from '../../shared/datas'
import type { Jogo } from './tipos'

/** A bola rolando ou o intervalo. */
export const emJogo = ({ estado }: Pick<Jogo, 'estado'>) =>
  estado === 'ao_vivo' || estado === 'intervalo'

export function temPlacar(jogo: Jogo): boolean {
  return jogo.gols_mandante !== null && jogo.gols_visitante !== null
}

/** Minuto do jogo em português. O fornecedor manda números ou textos em inglês. */
export function minuto(jogo: Jogo): string | null {
  const valor = jogo.minuto?.trim().replace(/['’]$/, '') ?? ''
  if (/^\d+(\s*\+\s*\d+)?$/.test(valor)) return `${valor} min`
  if ([valor, jogo.periodo ?? ''].some((v) => /^(ht|half[\s_-]?time)$/i.test(v))) return 'Intervalo'
  return null
}

/** Situação em poucas palavras, para o alto da tela de detalhe. */
export function resumo(jogo: Jogo): string {
  const tempo = minuto(jogo)
  switch (jogo.estado) {
    case 'ao_vivo':
      return tempo ? `Ao vivo, ${tempo}` : 'Ao vivo'
    case 'intervalo':
      return 'Intervalo'
    case 'interrompido':
      return tempo ? `Parou, ${tempo}` : 'Interrompido'
    case 'atrasado':
      return 'Atrasado'
    case 'encerrado':
      return 'Encerrado'
    case 'cancelado':
      return 'Cancelado'
    case 'adiado':
      return 'Adiado'
    case 'agendado':
      return jogo.inicio ? nomeDoDia(jogo.inicio) : 'Data a definir'
  }
}

export interface Secao {
  titulo: string
  texto?: string
  /** Ainda não começaram: o resumo do que falta disputar vem antes da primeira. */
  porVir?: boolean
  jogos: Jogo[]
}

const SEM_COMECAR: Jogo['estado'][] = ['agendado', 'atrasado', 'adiado']
export const porComecar = (jogo: Jogo) => SEM_COMECAR.includes(jogo.estado)

interface Dados {
  rodada: number
  jogos: Jogo[]
  /** De todas as rodadas. */
  adiados: Jogo[]
  /** Jogos ao vivo de outras rodadas. */
  outrosAoVivo: Jogo[]
}

export function separarEmSecoes({ rodada, jogos, adiados, outrosAoVivo }: Dados): Secao[] {
  const com = (estado: Jogo['estado']) => jogos.filter((jogo) => jogo.estado === estado)

  // O adiado da própria rodada que passou do novo horário já aparece em "Atrasados".
  const naListaDeAdiados = adiados.filter(
    (jogo) => jogo.rodada !== rodada || jogo.estado !== 'atrasado',
  )
  const idsAdiados = new Set(naListaDeAdiados.map((jogo) => jogo.id))
  const porVir = [...com('agendado'), ...com('adiado')].filter((jogo) => !idsAdiados.has(jogo.id))

  const dias = new Map<string, Secao>()
  for (const jogo of porVir) {
    const chave = jogo.inicio ? chaveDoDia(jogo.inicio) : 'sem-data'
    const secao = dias.get(chave) ?? {
      titulo: jogo.inicio ? nomeDoDia(jogo.inicio) : 'Data a definir',
      porVir: true,
      jogos: [],
    }
    secao.jogos.push(jogo)
    dias.set(chave, secao)
  }

  const secoes: Secao[] = [
    { titulo: 'Ao vivo', jogos: [...jogos.filter(emJogo), ...outrosAoVivo] },
    {
      titulo: 'Interrompidos',
      texto: 'Pararam antes do fim. Os pontos ficam provisórios até voltar.',
      jogos: com('interrompido'),
    },
    {
      titulo: 'Atrasados',
      texto: 'Passaram do horário e ainda não começaram.',
      jogos: com('atrasado'),
    },
    ...dias.values(),
    { titulo: 'Encerrados', jogos: com('encerrado') },
    { titulo: 'Cancelados', texto: 'Não serão mais jogados. Ninguém pontua.', jogos: com('cancelado') },
    {
      titulo: 'Jogos adiados',
      texto: 'Continuam valendo para a rodada de origem.',
      porVir: true,
      jogos: naListaDeAdiados,
    },
  ]
  return secoes.filter((secao) => secao.jogos.length > 0)
}

export function andamento(jogos: Jogo[]): string {
  const total = jogos.length
  const concluidos = jogos.filter((j) => j.estado === 'encerrado' || j.estado === 'cancelado').length
  if (total > 0 && concluidos === total) return `Completa: ${total} jogos.`
  const comecou = !jogos.every(porComecar)
  return comecou ? `Parcial: ${concluidos} de ${total} jogos.` : 'Ainda não começou.'
}

/** Mudanças que interessam a quem acompanha. Começar e terminar o jogo não entram. */
export function descreverMudanca(mudanca: {
  inicio_anterior: string | null
  inicio_novo: string | null
  estado_anterior: Jogo['estado']
  estado_novo: Jogo['estado']
}): string | null {
  const data = (valor: string | null) =>
    valor ? `${dia(valor)}, às ${hora(valor)}` : 'data a definir'
  const { inicio_anterior: antes, inicio_novo: depois, estado_anterior, estado_novo } = mudanca
  const mudouData = antes !== depois
  const mudouEstado = estado_anterior !== estado_novo

  if (mudouEstado && estado_novo === 'adiado') {
    return `Adiado: era ${data(antes)}, agora ${data(depois)}.`
  }
  if (mudouEstado && estado_novo === 'interrompido') return 'Interrompido.'
  if (mudouEstado && estado_novo === 'cancelado') return 'Cancelado.'
  if (estado_anterior === 'interrompido' && emJogo({ estado: estado_novo })) return 'Retomado.'
  if (mudouData) return `Data mudou: era ${data(antes)}, agora ${data(depois)}.`
  return null
}
