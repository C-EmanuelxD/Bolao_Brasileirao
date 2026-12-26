import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { useSemConexao } from '../../services/conexao'
import { seGuarda } from '../../services/memoria'
import { quando } from '../datas'
import estilos from './AvisoSemConexao.module.css'

/** Diz de quando são os dados da tela enquanto não dá para buscar os novos. */
export function AvisoSemConexao() {
  const semConexao = useSemConexao()
  const desde = useMaisAntigo()
  return (
    <div role="status">
      {semConexao && (
        <p className={estilos.aviso}>
          <strong>{navigator.onLine ? 'O servidor não respondeu.' : 'Sem conexão.'}</strong>{' '}
          {desde > 0 && `Última atualização ${quando(new Date(desde).toISOString())}.`}
        </p>
      )}
    </div>
  )
}

/** Entre os dados à vista, o horário do mais antigo: nenhum deles é de antes disso. */
function useMaisAntigo(): number {
  const consultas = useQueryClient()
  const cache = consultas.getQueryCache()
  return useSyncExternalStore(
    useCallback((ouvinte: () => void) => cache.subscribe(ouvinte), [cache]),
    () => {
      const horarios = cache
        .findAll({ type: 'active' })
        .filter(({ queryKey, state }) => seGuarda(queryKey) && state.dataUpdatedAt > 0)
        .map(({ state }) => state.dataUpdatedAt)
      return horarios.length > 0 ? Math.min(...horarios) : 0
    },
  )
}
