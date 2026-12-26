import { chaveDoDia, hora, nomeDoDia } from '../../shared/datas'
import type { Jogo } from '../jogos/tipos'
import { placarDe, type Gols, type Rascunho } from './envio'
import type { JogoComPalpite, Palpite } from './tipos'

type Rascunhos = ReadonlyMap<number, Rascunho>

/** 0: mandante. 1: visitante. */
export type Lado = 0 | 1
export const idDoGol = (jogoId: number, lado: Lado) => `gol-${jogoId}-${lado}`

export const placar = (palpite: Pick<Palpite, 'gols_mandante' | 'gols_visitante'>) =>
  `${palpite.gols_mandante} x ${palpite.gols_visitante}`

export function golsNaTela(item: JogoComPalpite, rascunho: Rascunho | undefined): Gols {
  if (!rascunho) return placarDe(item.palpite)
  return rascunho.estado === 'recusado' ? placarDe(rascunho.noServidor) : rascunho.gols
}

export const podeEditar = (item: JogoComPalpite, rascunhos: Rascunhos) =>
  item.jogo.palpite_aberto && rascunhos.get(item.jogo.id)?.estado !== 'recusado'

export interface Grupo {
  titulo: string
  itens: JogoComPalpite[]
}

/** Jogos abertos, por dia. O recusado continua na lista, para a pessoa ver o que houve. */
export function agruparAbertos(itens: JogoComPalpite[], rascunhos: Rascunhos): Grupo[] {
  const grupos = new Map<string, Grupo>()
  for (const item of itens) {
    const { jogo } = item
    if (!jogo.palpite_aberto && rascunhos.get(jogo.id)?.estado !== 'recusado') continue
    const chave = jogo.inicio ? chaveDoDia(jogo.inicio) : 'sem-data'
    const grupo = grupos.get(chave) ?? {
      titulo: jogo.inicio ? nomeDoDia(jogo.inicio) : 'Sem data',
      itens: [],
    }
    grupo.itens.push(item)
    grupos.set(chave, grupo)
  }
  // Sem data fica por último.
  const semData = grupos.get('sem-data')
  const comData = [...grupos.values()].filter((grupo) => grupo !== semData)
  return semData ? [...comData, semData] : comData
}

const COMECOU: Jogo['estado'][] = ['ao_vivo', 'intervalo', 'interrompido', 'encerrado']
export const comecou = (jogo: Jogo) => COMECOU.includes(jogo.estado)

/** Jogos que não aceitam mais palpite. */
export function agruparFechados(itens: JogoComPalpite[], rascunhos: Rascunhos): Grupo[] {
  const fechados = itens.filter(
    ({ jogo }) => !jogo.palpite_aberto && rascunhos.get(jogo.id)?.estado !== 'recusado',
  )
  return [
    { titulo: 'Já começaram', itens: fechados.filter(({ jogo }) => comecou(jogo)) },
    { titulo: 'Prazo encerrado', itens: fechados.filter(({ jogo }) => !comecou(jogo)) },
  ].filter((grupo) => grupo.itens.length > 0)
}

export function contarFeitos(itens: JogoComPalpite[], rascunhos: Rascunhos) {
  const abertos = itens.filter((item) => podeEditar(item, rascunhos))
  const feitos = abertos.filter(({ jogo, palpite }) => {
    const rascunho = rascunhos.get(jogo.id)
    if (!rascunho || rascunho.estado === 'incompleto') return palpite !== null
    return !rascunho.falhou && ['aguardando', 'salvando'].includes(rascunho.estado)
  })
  return { total: abertos.length, feitos: feitos.length }
}

const MINUTO = 60_000
const URGENTE = 3 * 60 * MINUTO

/** "1h18" ou "45 min". */
export function duracao(tempo: number): string {
  const minutos = Math.floor(tempo / MINUTO)
  if (minutos < 1) return 'menos de 1 min'
  if (minutos < 60) return `${minutos} min`
  return `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`
}

/** "18:30, fecha em 1h18". O tempo só aparece no dia do prazo. */
export function descreverPrazo(
  jogo: Jogo,
  agora: number,
  comDia = false,
): { texto: string; urgente: boolean } {
  const reaberto = jogo.foi_adiado || jogo.estado === 'adiado'
  if (!jogo.inicio) {
    const texto = reaberto ? 'Sem nova data, palpite reaberto' : 'Data a definir'
    return { texto, urgente: false }
  }
  const prazo = jogo.prazo_palpite ?? jogo.inicio
  const falta = Date.parse(prazo) - agora
  let texto = hora(jogo.inicio)
  if (comDia) texto = `${nomeDoDia(jogo.inicio)}, ${texto}`
  if (reaberto) texto += ', palpite reaberto'
  if (falta > 0 && chaveDoDia(prazo) === chaveDoDia(new Date(agora))) {
    texto += `, fecha em ${duracao(falta)}`
  }
  return { texto, urgente: falta > 0 && falta < URGENTE }
}
