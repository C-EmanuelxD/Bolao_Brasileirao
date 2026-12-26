import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  aoEncerrarSessao,
  apiPublica,
  guardarToken,
  lerErro,
  renovarAcesso,
} from '../../services/api'
import { marcarSemConexao } from '../../services/conexao'
import { devolverDados, esquecerTudo, guardarUsuario, lerUsuario } from '../../services/memoria'
import type { Acesso, Usuario } from '../../shared/types/acesso'
import { apagarCampeaoGuardado } from '../palpites/campeaoGuardado'
import { apagarTodos } from '../palpites/guardados'
import { Abertura } from './Abertura'
import { ContextoSessao } from './sessao'

// Quem já entrou neste aparelho não espera o servidor acordar para ver os últimos dados.
const DEMORA = 4000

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
    esquecerTudo()
    // Os dados de uma pessoa não podem aparecer para a próxima.
    consultas.clear()
  }, [consultas])

  const sair = useCallback(async () => {
    await apiPublica.post('/auth/sair')
    if (usuario) {
      apagarTodos(usuario.id)
      apagarCampeaoGuardado(usuario.id)
    }
    esquecer()
  }, [esquecer, usuario])

  useEffect(() => {
    if (usuario) guardarUsuario(usuario)
  }, [usuario])

  const continuar = useCallback(() => {
    const guardado = lerUsuario()
    // Sem token, os pedidos falham até o servidor voltar. Aí a sessão se renova sozinha.
    const abrirGuardado = () => {
      marcarSemConexao(true)
      devolverDados(consultas)
      setUsuario(guardado)
      setSituacao('pronta')
    }
    const demora = guardado ? setTimeout(abrirGuardado, DEMORA) : undefined
    return renovarAcesso()
      .then(
        (acesso) => {
          iniciar(acesso)
          setSituacao('pronta')
        },
        (erro) => {
          // 401 é o normal para quem ainda não entrou.
          if (lerErro(erro).status === 401) {
            esquecer()
            setSituacao('pronta')
          } else if (guardado) abrirGuardado()
          else setSituacao('sem-servidor')
        },
      )
      .finally(() => clearTimeout(demora))
  }, [consultas, iniciar, esquecer])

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
