import { createContext, useContext } from 'react'
import type { Acesso, Usuario } from '../../shared/types/acesso'

export interface Sessao {
  /** null quando ninguém entrou. */
  usuario: Usuario | null
  iniciar: (acesso: Acesso) => void
  /** Depois de mudar os próprios dados. */
  atualizarUsuario: (usuario: Usuario) => void
  /** Apaga a sessão deste aparelho, sem avisar o servidor. */
  esquecer: () => void
  sair: () => Promise<void>
}

export const ContextoSessao = createContext<Sessao | null>(null)

export function useSessao(): Sessao {
  const sessao = useContext(ContextoSessao)
  if (!sessao) throw new Error('useSessao precisa estar dentro de ProvedorSessao')
  return sessao
}
