import { Botao } from '../../shared/components/Botao'
import estilos from './AvisoNaoSalvos.module.css'
import { useSituacaoDoCampeao } from './campeaoGuardado'
import { useEnvio } from './envio'

/** O campeão escolhido sem conexão: ainda guardado no aparelho, ou recusado ao ser enviado. */
export function AvisoDoCampeaoGuardado() {
  const { campeao } = useEnvio()
  const { guardado, recusa } = useSituacaoDoCampeao(campeao)
  if (guardado) {
    return (
      <div className={estilos.aviso} role="status">
        <strong>Seu campeão, {guardado.clube.nome}, ainda não foi salvo</strong>
        Ele está guardado neste aparelho. Só vale se for salvo antes do primeiro jogo.
        <Botao onClick={() => void campeao.enviar()}>Salvar agora</Botao>
      </div>
    )
  }
  if (!recusa) return null
  return (
    <div className={estilos.aviso} role="alert">
      <strong>Confira seu palpite de campeão</strong>
      {recusa}
      <Botao variante="contorno" onClick={campeao.descartar}>
        Entendi
      </Botao>
    </div>
  )
}
