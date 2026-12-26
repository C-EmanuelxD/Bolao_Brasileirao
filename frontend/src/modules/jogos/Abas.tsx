import { NavLink } from 'react-router-dom'
import estilos from '../../shared/components/Abas.module.css'

export function Abas() {
  return (
    <nav className={estilos.abas} aria-label="Jogos e classificação">
      <NavLink to="/jogos">Jogos</NavLink>
      <NavLink to="/classificacao">Classificação</NavLink>
    </nav>
  )
}
