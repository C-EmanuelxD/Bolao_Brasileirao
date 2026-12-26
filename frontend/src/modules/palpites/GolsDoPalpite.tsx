import estilos from './GolsDoPalpite.module.css'
import type { Faixa } from './tipos'

interface Props {
  gols: [number, number]
  /** A cor diz o acerto. "placar" é o resultado do jogo. */
  faixa: Faixa | 'placar' | null
}

/** Duas placas pequenas, uma por time. */
export function GolsDoPalpite({ gols, faixa }: Props) {
  let cor = estilos.resultado
  if (faixa === null) cor = estilos.semPonto
  if (faixa === 'placar_exato') cor = estilos.exato
  if (faixa === 'placar') cor = estilos.placar
  return (
    <span className={`${estilos.gols} ${cor}`}>
      <b>{gols[0]}</b>
      <span className="so-leitor"> x </span>
      <b>{gols[1]}</b>
    </span>
  )
}
