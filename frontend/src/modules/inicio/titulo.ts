import type { PropsDoDestaque } from './Destaque'

/** O título quando não há lugar vazio para preencher. */
export function tituloSemVazios({ rodada, itens, editaveis, faltam }: PropsDoDestaque): string {
  if (editaveis.length === 0) {
    const fim = itens.every(({ jogo }) => ['encerrado', 'cancelado'].includes(jogo.estado))
    return `Rodada ${rodada} ${fim ? 'encerrada' : 'em andamento'}`
  }
  // Preenchido na tela, mas recusado, em conflito ou sem conexão. O aviso logo abaixo explica.
  return faltam > 0 ? 'Confira seus palpites' : `Rodada ${rodada} toda palpitada`
}
