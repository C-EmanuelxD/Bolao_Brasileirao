import estilos from './Placa.module.css'

/** Placar decorativo, com um caractere por placa. */
export function Placa({ texto }: { texto: string }) {
  return (
    <div className={estilos.placar} aria-hidden="true">
      {[...texto].map((caractere, posicao) => (
        <span key={posicao} className={estilos.placa}>
          {caractere}
        </span>
      ))}
    </div>
  )
}
