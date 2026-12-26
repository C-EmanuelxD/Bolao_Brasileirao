import { Link, NavLink, Outlet } from 'react-router-dom'
import { AvisoSemConexao } from './AvisoSemConexao'
import estilos from './LayoutAdmin.module.css'

/** Telas do administrador. */
export function LayoutAdmin() {
  return (
    <div className={estilos.app}>
      <nav className={estilos.barra} aria-label="Administração">
        <span className={estilos.marca}>Administração</span>
        <NavLink to="/admin" end>
          Painel
        </NavLink>
        <NavLink to="/admin/participantes">Participantes</NavLink>
        <NavLink to="/admin/placar">Corrigir placar</NavLink>
        <NavLink to="/admin/regras">Regras e prêmios</NavLink>
        <NavLink to="/admin/encerrar">Encerrar</NavLink>
        <NavLink to="/admin/historico">Histórico</NavLink>
        <Link to="/">Voltar ao bolão</Link>
      </nav>
      <main>
        <AvisoSemConexao />
        <Outlet />
      </main>
    </div>
  )
}
