import { useEffect, useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { GolsDoPalpite } from '../palpites/GolsDoPalpite'
import estilos from './ConfigurarRegras.module.css'
import { useSimulacao } from './consultas'
import { FAIXAS } from './faixas'
import type { PontosPorFaixa } from './tipos'

const ESPERA = 400

/** Exemplos com os pontos que estão na tela, mesmo sem salvar. A conta é do servidor. */
export function Simulacao({
  faixas,
  className,
}: {
  faixas: PontosPorFaixa | null
  className: string
}) {
  const digitadas = JSON.stringify(faixas)
  const [pedidas, setPedidas] = useState(digitadas)
  // Espera a pessoa parar de digitar.
  useEffect(() => {
    const espera = setTimeout(() => setPedidas(digitadas), ESPERA)
    return () => clearTimeout(espera)
  }, [digitadas])

  const simulacao = useSimulacao(JSON.parse(pedidas) as PontosPorFaixa | null)
  // Os pontos antigos ficam apagados até a conta nova chegar.
  const atrasada = pedidas !== digitadas || simulacao.isPlaceholderData

  return (
    <section className={className}>
      <h2>Como ficaria</h2>
      {faixas === null ? (
        <p className={estilos.nota}>Os exemplos aparecem quando os pontos estiverem certos.</p>
      ) : (
        <>
          <p className={estilos.nota}>Exemplos com os pontos desta tela, antes de salvar.</p>
          {simulacao.isError && <Aviso tipo="erro">{lerErro(simulacao.error).mensagem}</Aviso>}
          {!simulacao.data && simulacao.isFetching && <p role="status">Calculando…</p>}
          {simulacao.data && (
            <table className={estilos.exemplos} aria-busy={atrasada}>
              <thead>
                <tr>
                  <th scope="col">Palpite</th>
                  <th scope="col">Jogo</th>
                  <th scope="col">Acerto</th>
                  <th scope="col">Pontos</th>
                </tr>
              </thead>
              <tbody>
                {simulacao.data.map(({ palpite, placar, faixa, pontos }) => (
                  <tr key={`${palpite}-${placar}`}>
                    <td>
                      <GolsDoPalpite gols={palpite} faixa={faixa} />
                    </td>
                    <td>{placar.join(' x ')}</td>
                    <td>{FAIXAS.find((f) => f.faixa === faixa)?.nome ?? 'Nenhum'}</td>
                    <td>{pontos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}
