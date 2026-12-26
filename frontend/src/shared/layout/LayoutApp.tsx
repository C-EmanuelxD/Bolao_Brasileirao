import { Link, Outlet, useLocation } from 'react-router-dom'
import { useSessao } from '../../modules/auth/sessao'
import { Icone, type NomeIcone } from '../components/Icone'
import { AvisoSemConexao } from './AvisoSemConexao'
import estilos from './LayoutApp.module.css'

const ITENS: { nome: string; icone: NomeIcone; para: string; telas: string[] }[] = [
  { nome: 'Início', icone: 'inicio', para: '/inicio', telas: ['/inicio'] },
  { nome: 'Palpites', icone: 'palpites', para: '/palpites', telas: ['/palpites'] },
  { nome: 'Jogos', icone: 'jogos', para: '/jogos', telas: ['/jogos', '/classificacao'] },
  { nome: 'Ranking', icone: 'ranking', para: '/ranking', telas: ['/ranking', '/resultado'] },
  { nome: 'Mais', icone: 'mais', para: '/mais', telas: ['/mais', '/conta', '/campeao', '/regras'] },
  // No celular, as regras ficam dentro de Mais.
  { nome: 'Regras', icone: 'mais', para: '/regras', telas: ['/regras'] },
]

const SO_EM: Record<string, string> = {
  '/mais': estilos.soCelular,
  '/regras': estilos.soComputador,
}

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
            <li key={para} className={SO_EM[para]}>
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
          {usuario?.perfil === 'admin' && <Link to="/admin">Administrar</Link>}
          <Link to="/conta" aria-current={pathname === '/conta' ? 'page' : undefined}>
            {usuario?.nome}
          </Link>
        </div>
      </nav>
      <main>
        <AvisoSemConexao />
        <Outlet />
      </main>
    </div>
  )
}
