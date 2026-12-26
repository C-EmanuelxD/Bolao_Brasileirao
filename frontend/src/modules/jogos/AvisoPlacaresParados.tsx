import { Aviso } from '../../shared/components/Aviso'
import { quando } from '../../shared/datas'
import { useJogosAoVivo, useSincronizacao } from './consultas'

// Com jogo ao vivo, o servidor consulta os placares a cada 2 minutos.
const DEMORA_ACEITAVEL = 10 * 60_000

export function AvisoPlacaresParados() {
  const { data, dataUpdatedAt } = useSincronizacao()
  const aoVivo = useJogosAoVivo()
  if (!data?.ultima_tentativa) return null

  const ultima = data.ultima_atualizacao
  const demorou =
    Boolean(aoVivo.data?.length) &&
    ultima !== null &&
    dataUpdatedAt - Date.parse(ultima) > DEMORA_ACEITAVEL
  if (data.funcionando && !demorou) return null

  return (
    <Aviso tipo="alerta">
      Os placares podem estar desatualizados.{' '}
      {ultima && `A última atualização foi ${quando(ultima)}. `}
      Vamos tentar de novo sozinhos.
    </Aviso>
  )
}
