import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  aoEncerrarSessao,
  apiPublica,
  guardarToken,
  lerErro,
  renovarAcesso,
} from '../../services/api'
import type { Acesso, Usuario } from '../../shared/types/acesso'
import { apagarTodos } from '../palpites/guardados'
import { Abertura } from './Abertura'
import { ContextoSessao } from './sessao'

type Situacao = 'carregando' | 'sem-servidor' | 'pronta'

/** Ao abrir o site, tenta continuar a sessão pelo cookie do último login. */
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const consultas = useQueryClient()
  const [situacao, setSituacao] = useState<Situacao>('carregando')
  const [usuario, setUsuario] = useState<Usuario | null>(null)

  const iniciar = useCallback((acesso: Acesso) => {
    guardarToken(acesso.token_acesso)
    setUsuario(acesso.usuario)
  }, [])

  const esquecer = useCallback(() => {
    guardarToken(null)
    setUsuario(null)
    // Os dados de uma pessoa não podem aparecer para a próxima.
    consultas.clear()
  }, [consultas])

  const sair = useCallback(async () => {
    await apiPublica.post('/auth/sair')
    if (usuario) apagarTodos(usuario.id)
    esquecer()
  }, [esquecer, usuario])

  const continuar = useCallback(
    () =>
      renovarAcesso().then(
        (acesso) => {
          iniciar(acesso)
          setSituacao('pronta')
        },
        // 401 é o normal para quem ainda não entrou.
        (erro) => setSituacao(lerErro(erro).status === 401 ? 'pronta' : 'sem-servidor'),
      ),
    [iniciar],
  )

  useEffect(() => aoEncerrarSessao(esquecer), [esquecer])
  useEffect(() => {
    void continuar()
  }, [continuar])

  const sessao = useMemo(
    () => ({ usuario, iniciar, atualizarUsuario: setUsuario, esquecer, sair }),
    [usuario, iniciar, esquecer, sair],
  )

  if (situacao !== 'pronta') {
    return (
      <Abertura
        falhou={situacao === 'sem-servidor'}
        tentarDeNovo={() => {
          setSituacao('carregando')
          void continuar()
        }}
      />
    )
  }
  return <ContextoSessao value={sessao}>{children}</ContextoSessao>
}
