import { useEffect, useRef } from 'react'
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom'
import { Entrar } from './modules/auth/Entrar'
import { EsqueciSenha } from './modules/auth/EsqueciSenha'
import { RedefinirSenha } from './modules/auth/RedefinirSenha'
import { useSessao } from './modules/auth/sessao'
import { Conta } from './modules/conta/Conta'
import { Classificacao } from './modules/jogos/Classificacao'
import { DetalheDoJogo } from './modules/jogos/DetalheDoJogo'
import { Jogos } from './modules/jogos/Jogos'
import { Mais } from './modules/mais/Mais'
import { Campeao } from './modules/palpites/Campeao'
import { Palpites } from './modules/palpites/Palpites'
import { ProvedorEnvio } from './modules/palpites/ProvedorEnvio'
import { Convite } from './modules/participantes/Convite'
import { Participantes } from './modules/participantes/Participantes'
import { useAvisosDoServidor } from './services/avisos'
import { LayoutAdmin } from './shared/layout/LayoutAdmin'
import { LayoutApp } from './shared/layout/LayoutApp'

function App() {
  useFocoNoTitulo()
  return (
    <Routes>
      <Route element={<SoVisitante />}>
        <Route path="/entrar" element={<Entrar />} />
        <Route path="/esqueci-senha" element={<EsqueciSenha />} />
        <Route path="/convite" element={<Convite />} />
      </Route>
      {/* Aberta também para quem já entrou: o link pode ter vindo do administrador. */}
      <Route path="/redefinir-senha" element={<RedefinirSenha />} />
      <Route element={<SoParticipante />}>
        <Route element={<LayoutApp />}>
          <Route path="/palpites" element={<Palpites />} />
          <Route path="/campeao" element={<Campeao />} />
          <Route path="/jogos" element={<Jogos />} />
          <Route path="/jogos/:id" element={<DetalheDoJogo />} />
          <Route path="/classificacao" element={<Classificacao />} />
          <Route path="/mais" element={<Mais />} />
          <Route path="/conta" element={<Conta />} />
        </Route>
        <Route element={<SoAdministrador />}>
          <Route path="/admin/participantes" element={<Participantes />} />
        </Route>
      </Route>
      {/* Até a tela de início existir, o site abre nos jogos. */}
      <Route path="*" element={<Navigate to="/jogos" replace />} />
    </Routes>
  )
}

function SoParticipante() {
  const { usuario } = useSessao()
  const { pathname, search } = useLocation()
  if (usuario) return <Conectado key={usuario.id} usuarioId={usuario.id} />
  return <Navigate to="/entrar" replace state={{ voltarPara: pathname + search }} />
}

/** O que funciona em todas as telas de quem entrou: avisos do servidor e envio de palpites. */
function Conectado({ usuarioId }: { usuarioId: number }) {
  useAvisosDoServidor()
  return (
    <ProvedorEnvio usuarioId={usuarioId}>
      <Outlet />
    </ProvedorEnvio>
  )
}

/** Só esconde as telas. Quem barra de verdade é o servidor. */
function SoAdministrador() {
  const { usuario } = useSessao()
  return usuario?.perfil === 'admin' ? <LayoutAdmin /> : <Navigate to="/jogos" replace />
}

function SoVisitante() {
  const { usuario } = useSessao()
  const destino = (useLocation().state as { voltarPara?: string } | null)?.voltarPara ?? '/'
  return usuario ? <Navigate to={destino} replace /> : <Outlet />
}

/** Na troca de tela, leva o foco ao título, para o leitor de tela anunciar a mudança. */
function useFocoNoTitulo() {
  const { pathname } = useLocation()
  const tipo = useNavigationType()
  const anterior = useRef(pathname)
  useEffect(() => {
    if (anterior.current === pathname) return
    anterior.current = pathname
    document.querySelector('h1')?.focus({ preventScroll: true })
    // Ao voltar, o navegador devolve a pessoa ao ponto em que ela estava.
    if (tipo !== 'POP') window.scrollTo(0, 0)
  }, [pathname, tipo])
}

export default App
