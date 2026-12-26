import type { KeyboardEvent } from 'react'
import type { Jogo } from '../jogos/tipos'
import { idDoGol, type Lado } from './rodada'

interface Props {
  jogo: Jogo
  lado: Lado
  valor: number | null
  escolhido: boolean
  fechado?: boolean
  className: string
  /** Animação do número que acabou de entrar. */
  classeDoNumero?: string
  aoEscolher: (lado: Lado) => void
  aoDigitar: (lado: Lado, gols: number) => void
  aoApagar: (lado: Lado) => void
}

/** O lugar de um gol no celular. O teclado do site evita cobrir a tela. */
export function BotaoDoGol({
  jogo,
  lado,
  valor,
  escolhido,
  fechado = false,
  className,
  classeDoNumero,
  aoEscolher,
  aoDigitar,
  aoApagar,
}: Props) {
  const clube = (lado === 0 ? jogo.mandante : jogo.visitante).nome
  return (
    <button
      id={idDoGol(jogo.id, lado)}
      className={className}
      type="button"
      aria-label={`Gols de ${clube}: ${valor ?? 'vazio'}`}
      aria-pressed={escolhido}
      aria-disabled={fechado}
      onClick={() => !fechado && aoEscolher(lado)}
      onKeyDown={(evento: KeyboardEvent) => {
        if (fechado) return
        if (/^\d$/.test(evento.key)) aoDigitar(lado, Number(evento.key))
        else if (evento.key === 'Backspace' || evento.key === 'Delete') aoApagar(lado)
      }}
    >
      <span key={valor} className={classeDoNumero}>
        {valor}
      </span>
    </button>
  )
}
