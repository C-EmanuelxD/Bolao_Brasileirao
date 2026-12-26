import { ULTIMA_RODADA } from '../rodada'
import { Icone } from './Icone'
import estilos from './SeletorDeRodada.module.css'

interface Props {
  rodada: number
  aoMudar: (rodada: number) => void
  /** No lugar de "Rodada N". Ocupa toda a largura. */
  titulo?: string
}

export function SeletorDeRodada({ rodada, aoMudar, titulo }: Props) {
  const mudar = (nova: number) => {
    if (nova >= 1 && nova <= ULTIMA_RODADA) aoMudar(nova)
  }
  // aria-disabled no lugar de disabled: na última rodada, o botão não perde o foco.
  return (
    <div className={`${estilos.seletor} ${titulo ? estilos.largo : ''}`} role="group" aria-label="Rodada">
      <button
        type="button"
        aria-label="Rodada anterior"
        aria-disabled={rodada === 1}
        onClick={() => mudar(rodada - 1)}
      >
        <Icone nome="anterior" />
      </button>
      <strong aria-live="polite">{titulo ?? `Rodada ${rodada}`}</strong>
      <button
        type="button"
        aria-label="Próxima rodada"
        aria-disabled={rodada === ULTIMA_RODADA}
        onClick={() => mudar(rodada + 1)}
      >
        <Icone nome="proximo" />
      </button>
    </div>
  )
}
