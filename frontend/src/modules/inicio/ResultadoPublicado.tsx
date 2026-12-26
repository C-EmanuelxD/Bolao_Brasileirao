import { Link } from 'react-router-dom'
import { quemVenceu } from '../encerramento/textos'
import type { Resultado } from '../encerramento/tipos'
import estilos from './Inicio.module.css'

/** Com o vencedor divulgado, não há mais palpite a dar: ele ocupa o alto do Início. */
export function ResultadoPublicado({ resultado }: { resultado: Resultado }) {
  return (
    <header className={estilos.destaque}>
      <p>Resultado final do bolão 2027</p>
      <h1 tabIndex={-1} className={estilos.venceu}>
        {quemVenceu(resultado)}
      </h1>
      <Link to="/resultado" className={estilos.verResultado}>
        Ver o resultado
      </Link>
    </header>
  )
}
