import { useState } from 'react'
import { useEnvio, useSituacaoDosEnvios, type Gols } from './envio'
import { golsNaTela, idDoGol, type Lado } from './rodada'
import type { JogoComPalpite } from './tipos'

export interface Escolha {
  jogoId: number
  lado: Lado
}

/**
 * A digitação dos gols: ao receber um número, passa sozinha para o próximo lugar vazio.
 * Recebe os jogos que aceitam palpite, na ordem da tela.
 */
export function useDigitacao(editaveis: JogoComPalpite[]) {
  const envio = useEnvio()
  const { rascunhos } = useSituacaoDosEnvios()
  const [escolha, setEscolha] = useState<Escolha | null>(null)
  const [digitado, setDigitado] = useState<Escolha | null>(null)
  const achar = (jogoId: number | undefined) => editaveis.find(({ jogo }) => jogo.id === jogoId)

  function ir(proxima: Escolha | null) {
    setEscolha(proxima)
    // Só leva o foco para quem está digitando nos campos, e não no teclado da tela.
    // Na mesma hora: com atraso, o próximo número digitado cairia no campo anterior.
    if (proxima && document.activeElement?.id.startsWith('gol-')) {
      document.getElementById(idDoGol(proxima.jogoId, proxima.lado))?.focus()
    }
  }

  function gravar(item: JogoComPalpite, lado: Lado, valor: number | null): Gols {
    const antes = golsNaTela(item, rascunhos.get(item.jogo.id))
    const gols: Gols = lado === 0 ? [valor, antes[1]] : [antes[0], valor]
    envio.mudar(item.jogo, gols, item.palpite)
    return gols
  }

  function digitar(item: JogoComPalpite, lado: Lado, valor: number) {
    const jogoId = item.jogo.id
    const gols = gravar(item, lado, valor)
    setDigitado({ jogoId, lado })
    if (lado === 0) {
      ir({ jogoId, lado: 1 })
      return
    }
    // Próximo jogo com lugar vazio, começando pelo seguinte e dando a volta na lista.
    const posicao = editaveis.findIndex(({ jogo }) => jogo.id === jogoId)
    for (let passo = 1; passo <= editaveis.length; passo++) {
      const outro = editaveis[(posicao + passo) % editaveis.length]
      const dele = outro.jogo.id === jogoId ? gols : golsNaTela(outro, rascunhos.get(outro.jogo.id))
      const vazio = dele.indexOf(null)
      if (vazio >= 0) {
        ir({ jogoId: outro.jogo.id, lado: vazio as Lado })
        return
      }
    }
    ir(null)
  }

  function apagar(item: JogoComPalpite, lado: Lado) {
    const atual = golsNaTela(item, rascunhos.get(item.jogo.id))
    // Lugar já vazio: apaga o último número digitado.
    if (atual[lado] === null && digitado) {
      const anterior = achar(digitado.jogoId)
      if (anterior) {
        gravar(anterior, digitado.lado, null)
        ir(digitado)
      }
    } else {
      gravar(item, lado, null)
    }
    setDigitado(null)
  }

  return {
    escolha,
    /** O jogo escolhido, se ainda aceitar palpite. */
    escolhido: achar(escolha?.jogoId),
    /** O último número digitado. */
    digitado,
    digitar,
    apagar,
    escolher(jogoId: number, lado: Lado) {
      setEscolha({ jogoId, lado })
      setDigitado(null)
    },
    fechar() {
      if (escolha) document.getElementById(idDoGol(escolha.jogoId, escolha.lado))?.focus()
      setEscolha(null)
    },
  }
}
