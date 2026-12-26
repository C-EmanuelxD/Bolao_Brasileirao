import { useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { CorrigirPlacar } from './modules/administracao/CorrigirPlacar'
import { Historico } from './modules/administracao/Historico'
import { PainelDoAdmin } from './modules/administracao/PainelDoAdmin'
import { Entrar } from './modules/auth/Entrar'
import { EsqueciSenha } from './modules/auth/EsqueciSenha'
import { RedefinirSenha } from './modules/auth/RedefinirSenha'
import { useSessao } from './modules/auth/sessao'
import { Conta } from './modules/conta/Conta'
import { EncerrarBolao } from './modules/encerramento/EncerrarBolao'
import { ResultadoFinal } from './modules/encerramento/ResultadoFinal'
import { Inicio } from './modules/inicio/Inicio'
import { Classificacao } from './modules/jogos/Classificacao'
import { DetalheDoJogo } from './modules/jogos/DetalheDoJogo'
import { Jogos } from './modules/jogos/Jogos'
import { Mais } from './modules/mais/Mais'
import { Campeao } from './modules/palpites/Campeao'
import { Palpites } from './modules/palpites/Palpites'
import { ProvedorEnvio } from './modules/palpites/ProvedorEnvio'
import { Convite } from './modules/participantes/Convite'
import { Participantes } from './modules/participantes/Participantes'
import { Ranking } from './modules/ranking/Ranking'
import { ConfigurarRegras } from './modules/regras/ConfigurarRegras'
import { Regras } from './modules/regras/Regras'
import { useAvisosDoServidor } from './services/avisos'
import { useMemoria } from './services/useMemoria'
import { LayoutAdmin } from './shared/layout/LayoutAdmin'
import { LayoutApp } from './shared/layout/LayoutApp'
import type { Usuario } from './shared/types/acesso'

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
          <Route path="/inicio" element={<Inicio />} />
          <Route path="/palpites" element={<Palpites />} />
          <Route path="/campeao" element={<Campeao />} />
          <Route path="/jogos" element={<Jogos />} />
          <Route path="/jogos/:id" element={<DetalheDoJogo />} />
          <Route path="/classificacao" element={<Classificacao />} />
          <Route path="/ranking/:id?" element={<Ranking />} />
          <Route path="/resultado" element={<ResultadoFinal />} />
          <Route path="/regras" element={<Regras />} />
          <Route path="/mais" element={<Mais />} />
          <Route path="/conta" element={<Conta />} />
        </Route>
        <Route element={<SoAdministrador />}>
          <Route path="/admin" element={<PainelDoAdmin />} />
          <Route path="/admin/participantes" element={<Participantes />} />
          <Route path="/admin/placar" element={<CorrigirPlacar />} />
          <Route path="/admin/regras" element={<ConfigurarRegras />} />
          <Route path="/admin/encerrar" element={<EncerrarBolao />} />
          <Route path="/admin/historico" element={<Historico />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/inicio" replace />} />
    </Routes>
  )
}

function SoParticipante() {
  const { usuario } = useSessao()
  const { pathname, search } = useLocation()
  if (usuario) return <Conectado key={usuario.id} usuario={usuario} />
  return <Navigate to="/entrar" replace state={{ voltarPara: pathname + search }} />
}

/** O que funciona em todas as telas de quem entrou: avisos do servidor, memória e envio de palpites. */
function Conectado({ usuario }: { usuario: Usuario }) {
  useAvisosDoServidor()
  useMemoria(usuario)
  return (
    <ProvedorEnvio usuarioId={usuario.id}>
      <Outlet />
    </ProvedorEnvio>
  )
}

/** Só esconde as telas. Quem barra de verdade é o servidor. */
function SoAdministrador() {
  const { usuario } = useSessao()
  return usuario?.perfil === 'admin' ? <LayoutAdmin /> : <Navigate to="/inicio" replace />
}

function SoVisitante() {
  const { usuario } = useSessao()
  const { pathname, state } = useLocation()
  const [jaTinhaEntrado] = useState(usuario !== null)
  // Quem acaba de criar a conta escolhe o campeão antes de tudo.
  if (usuario && !jaTinhaEntrado && pathname === '/convite') {
    return <Navigate to="/campeao" replace state={{ contaNova: true }} />
  }
  const destino = (state as { voltarPara?: string } | null)?.voltarPara ?? '/'
  return usuario ? <Navigate to={destino} replace /> : <Outlet />
}

/**
 * Na troca de tela, leva o foco ao título, para o leitor de tela anunciar a mudança.
 * Uma tela pode apontar outro lugar com data-foco, ou pedir manterFoco ao navegar.
 */
function useFocoNoTitulo() {
  const { pathname, state } = useLocation()
  const manterFoco = (state as { manterFoco?: boolean } | null)?.manterFoco === true
  const tipo = useNavigationType()
  const anterior = useRef(pathname)
  useEffect(() => {
    if (anterior.current === pathname) return
    anterior.current = pathname
    if (manterFoco) return
    const destino =
      document.querySelector<HTMLElement>('[data-foco]') ?? document.querySelector('h1')
    destino?.focus({ preventScroll: true })
    // Ao voltar, o navegador devolve a pessoa ao ponto em que ela estava.
    if (tipo !== 'POP') window.scrollTo(0, 0)
  }, [pathname, tipo, manterFoco])
}

export default App
