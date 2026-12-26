import { useQueryClient, type Query } from '@tanstack/react-query'
import { useEffect } from 'react'
import { consultaDaClassificacao, consultaDaRodadaAtual } from '../modules/jogos/consultas'
import { consultaDaRodada, consultaDoCampeao } from '../modules/palpites/consultas'
import { consultaDaPessoa, consultaDoRanking } from '../modules/ranking/consultas'
import { consultaDasRegras } from '../modules/regras/consultas'
import type { Usuario } from '../shared/types/acesso'
import { apiPublica } from './api'
import { assinarConexao, estaSemConexao } from './conexao'
import { devolverDados, guardarDados, seGuarda } from './memoria'

const PAUSA = 500
const PREPARAR = 5_000
const PERGUNTAR = 15_000

/** Guarda no aparelho o que chega do servidor e, sem conexão, mostra o que foi guardado. */
export function useMemoria({ id, participa }: Usuario): void {
  const consultas = useQueryClient()

  useEffect(() => {
    const mudaram = new Set<Query>()
    let espera: ReturnType<typeof setTimeout> | undefined

    function gravar() {
      clearTimeout(espera)
      espera = undefined
      for (const { queryHash, queryKey, state } of mudaram) {
        if (state.data !== undefined) {
          guardarDados(queryHash, queryKey, state.data, state.dataUpdatedAt)
        }
      }
      mudaram.clear()
    }

    const parar = consultas.getQueryCache().subscribe((aviso) => {
      if (aviso.type !== 'updated' || aviso.action.type !== 'success') return
      // Sem conexão, o que muda veio do próprio aparelho.
      if (estaSemConexao() || !seGuarda(aviso.query.queryKey)) return
      mudaram.add(aviso.query)
      espera ??= setTimeout(gravar, PAUSA)
    })
    // No celular, a página pode ser encerrada sem aviso depois de sair da tela.
    window.addEventListener('pagehide', gravar)
    return () => {
      parar()
      window.removeEventListener('pagehide', gravar)
      // Quem saiu do bolão não deixa dados para trás.
      clearTimeout(espera)
    }
  }, [consultas])

  useEffect(() => {
    let relogio: ReturnType<typeof setInterval> | undefined
    let desde = 0

    function conferir() {
      clearInterval(relogio)
      if (estaSemConexao()) {
        desde ||= Date.now()
        devolverDados(consultas)
        // Com rede e sem servidor, ninguém avisa quando ele volta.
        relogio = setInterval(() => {
          if (navigator.onLine) void apiPublica.get('/regras').catch(() => undefined)
        }, PERGUNTAR)
      } else if (desde > 0) {
        const queda = desde
        desde = 0
        void consultas.refetchQueries(
          { type: 'active', predicate: ({ state }) => state.dataUpdatedAt < queda },
          { cancelRefetch: false },
        )
      }
    }

    conferir()
    const parar = assinarConexao(conferir)
    return () => {
      parar()
      clearInterval(relogio)
    }
  }, [consultas])

  // O que toda pessoa consulta fica pronto mesmo que ela não abra cada tela antes de a rede cair.
  useEffect(() => {
    const relogio = setTimeout(() => {
      if (estaSemConexao()) return
      const buscar = <T extends { queryKey: readonly unknown[]; queryFn: () => Promise<unknown> }>(
        consulta: T,
      ) => void consultas.prefetchQuery({ ...consulta, staleTime: Infinity })
      buscar(consultaDaRodadaAtual)
      buscar(consultaDaClassificacao)
      buscar(consultaDoRanking('agora', null))
      buscar(consultaDasRegras)
      if (participa !== false) {
        buscar(consultaDaRodada(null))
        buscar(consultaDoCampeao)
        buscar(consultaDaPessoa(id))
      }
    }, PREPARAR)
    return () => clearTimeout(relogio)
  }, [consultas, id, participa])
}
