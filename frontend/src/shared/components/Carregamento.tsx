import type { UseQueryResult } from '@tanstack/react-query'
import { lerErro } from '../../services/api'
import { Aviso } from './Aviso'
import { Botao } from './Botao'

interface Props {
  consulta: UseQueryResult<unknown>
  texto: string
}

/** Para enquanto não há dados: mostra a espera ou o erro, com a opção de tentar de novo. */
export function Carregamento({ consulta, texto }: Props) {
  // A consulta espera a rede voltar, ou falhou por falta dela.
  if (consulta.fetchStatus === 'paused' || (consulta.isError && !navigator.onLine)) {
    return (
      <Aviso tipo="alerta">
        Esta parte não está guardada neste aparelho. Ela aparece quando a internet voltar.
      </Aviso>
    )
  }
  if (!consulta.isError) {
    return (
      <p role="status" style={{ marginTop: 20 }}>
        {texto}
      </p>
    )
  }
  return (
    <>
      <Aviso tipo="erro">{lerErro(consulta.error).mensagem}</Aviso>
      <div style={{ marginTop: 16, maxWidth: 480 }}>
        <Botao onClick={() => void consulta.refetch()} ocupado={consulta.isFetching && 'Tentando…'}>
          Tentar de novo
        </Botao>
      </div>
    </>
  )
}
