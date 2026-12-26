import { Link, NavLink, Outlet } from 'react-router-dom'
import estilos from './LayoutAdmin.module.css'

/** Telas do administrador. Painel, placares, regras e histórico entram na barra quando existirem. */
export function LayoutAdmin() {
  return (
    <div className={estilos.app}>
      <nav className={estilos.barra} aria-label="Administração">
        <span className={estilos.marca}>Administração</span>
        <NavLink to="/admin/participantes">Participantes</NavLink>
        <Link to="/">Voltar ao bolão</Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
