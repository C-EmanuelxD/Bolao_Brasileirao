import { dia } from '../../shared/datas'
import type { Andamento, Ranking, RodadaDaPessoa, Visao } from './tipos'

const formato = new Intl.NumberFormat('pt-BR')

/** "2.805" */
export const numero = (valor: number) => formato.format(valor)

/** "1 jogo", "187 jogos". */
export const contar = (valor: number, um: string, varios: string) =>
  `${numero(valor)} ${valor === 1 ? um : varios}`

export const comecou = ({ concluidos, em_andamento }: Andamento) => concluidos + em_andamento > 0

/** Antes do primeiro jogo todos empatam em zero, e a posição não diz nada. */
export function temPosicoes({ andamento, homologado_em }: Ranking, visao: Visao): boolean {
  if (homologado_em && visao !== 'rodada') return true
  return visao === 'definitivo' ? andamento.concluidos > 0 : comecou(andamento)
}

/** O que os pontos da tela significam, logo acima da tabela. */
export function explicar({ andamento, provisorio, homologado_em }: Ranking, visao: Visao): string {
  const { concluidos, em_andamento } = andamento
  if (visao !== 'rodada' && homologado_em) {
    return `Resultado final, publicado em ${dia(homologado_em)}.`
  }
  if (visao === 'definitivo') {
    return concluidos > 0 ? 'Só os jogos encerrados.' : 'Nenhum jogo terminou ainda.'
  }
  if (!comecou(andamento)) {
    return visao === 'rodada'
      ? 'Esta rodada ainda não começou.'
      : 'O campeonato ainda não começou. As posições aparecem no primeiro jogo.'
  }
  if (em_andamento > 0) {
    const jogos = contar(em_andamento, 'jogo em andamento', 'jogos em andamento')
    return `Posições provisórias: ${jogos}.`
  }
  if (provisorio) {
    return 'Todos os jogos terminaram. As posições são provisórias até o resultado ser publicado.'
  }
  return andamento.parcial
    ? 'Nenhum jogo em andamento: todos os pontos são definitivos.'
    : 'Rodada completa: todos os pontos são definitivos.'
}

/** De onde vêm os pontos de uma pessoa em uma rodada. */
export function explicarRodada({ andamento, definitivos, provisorios }: RodadaDaPessoa): string {
  if (!comecou(andamento)) return 'Ainda não começou'
  if (!andamento.parcial) return 'Completa, todos os pontos são definitivos'
  if (provisorios === 0) {
    return andamento.em_andamento > 0
      ? 'Parcial, com jogo em andamento'
      : 'Parcial, todos os pontos são definitivos'
  }
  if (definitivos === 0) return 'Parcial, todos os pontos são provisórios'
  return `Parcial: ${definitivos} definitivos e ${provisorios} provisórios`
}
