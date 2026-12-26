import { Link } from 'react-router-dom'
import { hora, nomeDoDia } from '../../shared/datas'
import { useAdiados } from '../jogos/consultas'
import { usePalpitesDasRodadas } from './consultas'
import estilos from './Palpites.module.css'
import { placar } from './rodada'

interface Props {
  rodada: number
  /** No Início, só o que ainda falta preencher. */
  soSemPalpite?: boolean
}

/** Jogos de outras rodadas que mudaram de data. Sem isto, só apareceriam na rodada de origem. */
export function AvisoAdiados({ rodada, soSemPalpite = false }: Props) {
  const { data } = useAdiados()
  const abertos = (data ?? []).filter((jogo) => jogo.rodada !== rodada && jogo.palpite_aberto)
  const { porJogo } = usePalpitesDasRodadas(abertos.map((jogo) => jogo.rodada))
  const jogos = soSemPalpite
    ? abertos.filter(({ id }) => porJogo.get(id)?.palpite === null)
    : abertos
  if (jogos.length === 0) return null

  return (
    <section className={estilos.adiados}>
      <h2>Jogos adiados</h2>
      <p>De outras rodadas. O palpite foi reaberto e vale para a rodada de origem.</p>
      {jogos.map((jogo) => {
        const item = porJogo.get(jogo.id)
        return (
          <Link key={jogo.id} to={`/palpites?rodada=${jogo.rodada}`} className={estilos.fechado}>
            <span>
              <strong>
                {jogo.mandante.nome} x {jogo.visitante.nome}
              </strong>
              <small>
                Rodada {jogo.rodada},{' '}
                {jogo.inicio
                  ? `${nomeDoDia(jogo.inicio).toLowerCase()}, às ${hora(jogo.inicio)}`
                  : 'sem nova data'}
              </small>
            </span>
            {item && (
              <span className={item.palpite ? undefined : estilos.falta}>
                {item.palpite ? `Palpite ${placar(item.palpite)}` : 'Sem palpite'}
              </span>
            )}
          </Link>
        )
      })}
    </section>
  )
}
