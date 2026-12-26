import { chaveDoDia, hora, nomeDoDia } from '../../shared/datas'
import type { Jogo } from '../jogos/tipos'
import { duracao } from '../palpites/rodada'
import type { JogoComPalpite } from '../palpites/tipos'
import { contar, numero } from '../ranking/textos'
import type { LinhaDoRanking } from '../ranking/tipos'

const prazoDe = (jogo: Jogo) => jogo.prazo_palpite ?? jogo.inicio
export const confronto = (jogo: Jogo) => `${jogo.mandante.nome} x ${jogo.visitante.nome}`

/** Quem fecha antes vem primeiro. Jogo sem data fica por último. */
export function porPrazo(itens: JogoComPalpite[]): JogoComPalpite[] {
  const valor = ({ jogo }: JogoComPalpite) => Date.parse(prazoDe(jogo) ?? '') || Infinity
  return [...itens].sort((a, b) => {
    const [x, y] = [valor(a), valor(b)]
    return x === y ? 0 : x - y
  })
}

/** "Bahia x São Paulo fecha em 1h18" ou "… fecha amanhã, às 16:00". */
export function tituloDoJogo(jogo: Jogo, agora: number): string {
  const prazo = prazoDe(jogo)
  if (!prazo) return `${confronto(jogo)}, ainda sem data`
  const falta = Date.parse(prazo) - agora
  if (falta <= 0) return `${confronto(jogo)} está fechando`
  if (chaveDoDia(prazo) === chaveDoDia(new Date(agora))) {
    return `${confronto(jogo)} fecha em ${duracao(falta)}`
  }
  return `${confronto(jogo)} fecha ${nomeDoDia(prazo).toLowerCase()}, às ${hora(prazo)}`
}

export const faltamPalpites = (faltam: number) =>
  `${faltam === 1 ? 'Falta' : 'Faltam'} ${contar(faltam, 'palpite', 'palpites')}`

/** Quanto falta para a posição de cima. */
export function descreverDistancia(linhas: LinhaDoRanking[], minha: LinhaDoRanking): string {
  const acima = linhas.filter(({ posicao }) => posicao < minha.posicao).at(-1)
  if (!acima) {
    const juntos = linhas.filter(({ posicao }) => posicao === minha.posicao).length
    return juntos > 1 ? 'Você divide a liderança' : 'Você está na frente'
  }
  const falta = acima.total - minha.total
  const quem = `${acima.pessoa.nome}, em ${acima.posicao}º`
  if (falta === 0) return `Mesmos pontos de ${quem}`
  return `${falta === 1 ? 'Falta' : 'Faltam'} ${numero(falta)} para alcançar ${quem}`
}
