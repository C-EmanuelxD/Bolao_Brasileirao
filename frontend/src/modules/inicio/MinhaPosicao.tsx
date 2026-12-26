import { Link } from 'react-router-dom'
import { Icone } from '../../shared/components/Icone'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useSessao } from '../auth/sessao'
import { PlacaPontos } from '../palpites/PlacaPontos'
import { useRanking } from '../ranking/consultas'
import { TabelaRanking } from '../ranking/TabelaRanking'
import { contar, numero, temPosicoes } from '../ranking/textos'
import estilos from './Inicio.module.css'
import { descreverDistancia } from './textos'

const LINHAS = 6

/** Antes do primeiro jogo todos empatam em zero, e o bloco não aparece. */
export function MinhaPosicao() {
  const { data } = useRanking('agora')
  const eu = useSessao().usuario?.id
  const telaLarga = useTelaLarga()
  if (!data || !temPosicoes(data, 'agora') || data.linhas.length === 0) return null

  const { linhas, provisorio, andamento } = data
  const indice = linhas.findIndex(({ pessoa }) => pessoa.id === eu)
  const minha = linhas.at(indice === -1 ? linhas.length : indice)
  const porEnquanto = provisorio ? ', por enquanto' : ''

  if (telaLarga || !minha) {
    // Quem está longe do topo vê as pessoas em volta.
    const inicio = Math.max(0, Math.min(indice - LINHAS / 2, linhas.length - LINHAS))
    return (
      <section>
        <div className={estilos.titulo}>
          <h2>{minha ? `Você está em ${minha.posicao}º${porEnquanto}` : 'Ranking'}</h2>
          <Link to="/ranking">Ver ranking</Link>
        </div>
        <TabelaRanking
          dados={{ ...data, linhas: linhas.slice(inicio, inicio + LINHAS) }}
          visao="agora"
          comPosicoes
          eu={eu}
          aberta={undefined}
          resumida
        />
      </section>
    )
  }

  const provisorios = minha.provisorios + (provisorio ? minha.bonus_campeao : 0)
  return (
    <Link to="/ranking" className={estilos.posicao}>
      <span className={estilos.lugar}>{minha.posicao}º</span>
      <span>
        <strong>
          {contar(minha.total, 'ponto', 'pontos')}
          {porEnquanto}
        </strong>
        {provisorios > 0 && (
          <span className={estilos.parcelas}>
            {contar(minha.definitivos, 'definitivo', 'definitivos')}{' '}
            <PlacaPontos situacao_pontos="provisorio" faixa={null} pontos={provisorios} />
          </span>
        )}
        {provisorios === 0 && andamento.em_andamento > 0 && <span>Nenhum ponto provisório</span>}
        <small>
          {data.homologado_em
            ? `Resultado final, entre ${numero(linhas.length)} pessoas`
            : descreverDistancia(linhas, minha)}
        </small>
      </span>
      <Icone nome="proximo" />
    </Link>
  )
}
