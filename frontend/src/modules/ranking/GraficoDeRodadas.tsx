import estilos from './Grafico.module.css'
import { comecou, contar } from './textos'
import type { RodadaDaPessoa } from './tipos'

const ALTURA = 96
// Com mais barras que isto, os números se encostam. O da rodada escolhida está logo abaixo.
const CABEM_NUMEROS = 22

interface Props {
  nome: string
  rodadas: RodadaDaPessoa[]
  escolhida: number | null
  /** Atalho para mouse e toque. Pelo teclado, a troca é nas setas da rodada. */
  aoEscolher: ((rodada: number) => void) | undefined
}

export function GraficoDeRodadas({ nome, rodadas, escolhida, aoEscolher }: Props) {
  const disputadas = rodadas.filter(({ andamento }) => comecou(andamento))
  const ultima = disputadas.at(-1)?.rodada
  if (ultima === undefined) return <p className={estilos.vazio}>Nenhuma rodada começou ainda.</p>

  const barras = rodadas.filter(({ rodada }) => rodada <= ultima)
  const maior = Math.max(1, ...barras.map(({ total }) => total))
  const altura = (pontos: number) => Math.max(4, (pontos / maior) * ALTURA)
  const comNumeros = barras.length <= CABEM_NUMEROS
  const texto = disputadas
    .map(({ rodada, total, provisorios }) => {
      const provisoria = provisorios > 0 ? `, ${provisorios} provisórios` : ''
      return `rodada ${rodada}: ${total}${provisoria}`
    })
    .join('; ')

  return (
    <div
      className={estilos.grafico}
      role="img"
      aria-label={`Pontos por rodada de ${nome}: ${texto}.`}
    >
      {barras.map((barra) => {
        const { rodada, total, definitivos, provisorios, andamento } = barra
        const valendo = comecou(andamento)
        const daVez = rodada === escolhida
        return (
          <div
            key={rodada}
            className={`${estilos.barra} ${daVez ? estilos.escolhida : ''}`}
            title={
              valendo ? `Rodada ${rodada}: ${contar(total, 'ponto', 'pontos')}` : `Rodada ${rodada}`
            }
            data-escolhivel={aoEscolher ? true : undefined}
            onClick={aoEscolher && (() => aoEscolher(rodada))}
          >
            <span className={estilos.valor}>{valendo && comNumeros ? total : ''}</span>
            {provisorios > 0 && (
              <span className={estilos.provisorio} style={{ height: altura(provisorios) }} />
            )}
            {definitivos > 0 && (
              <span className={estilos.definitivo} style={{ height: altura(definitivos) }} />
            )}
            <span className={estilos.rodada}>
              {rodada === 1 || rodada % 5 === 0 || rodada === ultima ? rodada : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}
