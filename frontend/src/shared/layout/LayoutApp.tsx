import { Link, Outlet, useLocation } from 'react-router-dom'
import { useSessao } from '../../modules/auth/sessao'
import { Icone, type NomeIcone } from '../components/Icone'
import estilos from './LayoutApp.module.css'

// Início e Ranking entram aqui quando as telas existirem.
const ITENS: { nome: string; icone: NomeIcone; para: string; telas: string[] }[] = [
  { nome: 'Palpites', icone: 'palpites', para: '/palpites', telas: ['/palpites'] },
  { nome: 'Jogos', icone: 'jogos', para: '/jogos', telas: ['/jogos', '/classificacao'] },
  { nome: 'Mais', icone: 'mais', para: '/mais', telas: ['/mais', '/conta', '/campeao'] },
]

/** Telas de quem já entrou: conteúdo e menu principal. */
export function LayoutApp() {
  const { pathname } = useLocation()
  const { usuario } = useSessao()
  return (
    <div className={estilos.app}>
      <nav className={estilos.menu} aria-label="Principal">
        <span className={estilos.marca}>Bolão do Brasileirão</span>
        <ul>
          {ITENS.map(({ nome, icone, para, telas }) => (
            <li key={para} className={para === '/mais' ? estilos.soCelular : undefined}>
              <Link
                to={para}
                aria-current={telas.some((t) => pathname.startsWith(t)) ? 'page' : undefined}
              >
                <Icone nome={icone} />
                {nome}
              </Link>
            </li>
          ))}
        </ul>
        {/* No computador, estes dois ocupam o lugar de Mais. */}
        <div className={estilos.pessoa}>
          {usuario?.perfil === 'admin' && <Link to="/admin/participantes">Administrar</Link>}
          <Link to="/conta" aria-current={pathname === '/conta' ? 'page' : undefined}>
            {usuario?.nome}
          </Link>
        </div>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
