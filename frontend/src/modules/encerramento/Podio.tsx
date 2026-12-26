import { dinheiro } from '../../shared/dinheiro'
import { contar } from '../ranking/textos'
import estilos from './Podio.module.css'
import type { LinhaFinal } from './tipos'

/** `claro`: sobre o fundo anil do resultado final. */
export function Podio({ linhas, claro = false }: { linhas: LinhaFinal[]; claro?: boolean }) {
  return (
    <ol className={claro ? `${estilos.podio} ${estilos.claro}` : estilos.podio}>
      {linhas.map(({ posicao, pessoa, total, premio_centavos }) => (
        <li key={pessoa.id}>
          <span className={estilos.lugar}>{posicao}º</span>
          <span className={estilos.pessoa}>
            <strong>{pessoa.nome}</strong>
            <small>{contar(total, 'ponto', 'pontos')}</small>
          </span>
          <span className={estilos.premio}>
            {premio_centavos === null ? 'Sem prêmio' : dinheiro(premio_centavos)}
          </span>
        </li>
      ))}
    </ol>
  )
}
