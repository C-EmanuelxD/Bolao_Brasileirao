import { Link } from 'react-router-dom'
import { Botao } from '../../shared/components/Botao'
import estilos from './AvisoNaoSalvos.module.css'
import { useEnvio, useSituacaoDosEnvios } from './envio'

/** O que não foi salvo, em qualquer rodada. Fora de Palpites, a rodada é null. */
export function AvisoNaoSalvos({ rodada }: { rodada: number | null }) {
  const envio = useEnvio()
  const { rascunhos, enviando, anuncio, recuperados } = useSituacaoDosEnvios()
  const todos = [...rascunhos.values()]
  const falhas = todos.filter((r) => r.falhou && r.estado !== 'incompleto').length
  // Os da rodada aberta já se explicam no próprio jogo.
  const deOutras = todos.filter(
    (r) => r.rodada !== rodada && ['conflito', 'recusado', 'invalido'].includes(r.estado),
  )

  return (
    <>
      <p className="so-leitor" role="status">
        {anuncio}
      </p>
      {falhas > 0 && (
        <div className={estilos.aviso} role="alert">
          <strong>
            {navigator.onLine ? '' : 'Sem conexão: '}
            {falhas === 1 ? '1 palpite não foi salvo' : `${falhas} palpites não foram salvos`}
          </strong>
          {falhas === 1
            ? 'Ele está guardado neste aparelho. Só vale se for salvo antes do jogo.'
            : 'Eles estão guardados neste aparelho. Só valem se forem salvos antes de cada jogo.'}
          <Botao onClick={() => void envio.enviar()} ocupado={enviando && 'Salvando…'}>
            Salvar agora
          </Botao>
        </div>
      )}
      {falhas === 0 && recuperados && (
        <p className={estilos.recuperados} role="status">
          {recuperados}
        </p>
      )}
      {deOutras.map(({ jogoId, rodada: outra, confronto }) => (
        <div key={jogoId} className={estilos.aviso}>
          <strong>Confira seu palpite de {confronto}</strong>
          <Link to={`/palpites?rodada=${outra}`} replace={rodada !== null}>
            Ver na rodada {outra}
          </Link>
        </div>
      ))}
    </>
  )
}
