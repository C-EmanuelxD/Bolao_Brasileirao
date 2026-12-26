import { Link, useSearchParams } from 'react-router-dom'
import { dinheiro } from '../../shared/dinheiro'
import { PlacaPontos } from '../palpites/PlacaPontos'
import estilos from './Ranking.module.css'
import { contar, numero } from './textos'
import type { LinhaDoRanking, Ranking, Visao } from './tipos'

export const ID_DA_MINHA_LINHA = 'minha-linha'

interface Props {
  dados: Ranking
  visao: Visao
  comPosicoes: boolean
  eu: number | undefined
  /** Pessoa mostrada ao lado, no computador. */
  aberta: number | undefined
  /** Só posição, nome, provisórios e total, para o Início. */
  resumida?: boolean
}

export function TabelaRanking({ dados, visao, comPosicoes, eu, aberta, resumida = false }: Props) {
  const [parametros] = useSearchParams()
  const { provisorio, homologado_em, linhas } = dados
  // Sem pontos definitivos, todos partem do 1º lugar, e "cai 4" não diria nada.
  const comMovimento = visao === 'agora' && provisorio && linhas.some((x) => x.definitivos > 0)

  return (
    <table className={estilos.tabela}>
      <thead>
        <tr>
          <th scope="col">Pos.</th>
          <th scope="col">Nome</th>
          {!resumida && (
            <>
              <th scope="col" className={estilos.soLarga}>
                Exatos
              </th>
              <th scope="col" className={estilos.soLarga}>
                Certos
              </th>
            </>
          )}
          {provisorio && (
            <>
              {!resumida && (
                <th scope="col" className={estilos.soLarga}>
                  Definitivos
                </th>
              )}
              <th scope="col">Provisórios</th>
            </>
          )}
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((linha) => {
          const { pessoa, exatos, certos, bonus_campeao, premio_centavos } = linha
          const souEu = pessoa.id === eu
          return (
            <tr
              key={pessoa.id}
              className={[souEu && estilos.eu, pessoa.id === aberta && estilos.aberta]
                .filter(Boolean)
                .join(' ')}
            >
              <td className={estilos.posicao}>
                {comPosicoes ? (
                  `${linha.posicao}º`
                ) : (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="so-leitor">Sem posição</span>
                  </>
                )}
              </td>
              <th scope="row">
                <Link
                  id={souEu ? ID_DA_MINHA_LINHA : undefined}
                  to={{ pathname: `/ranking/${pessoa.id}`, search: parametros.toString() }}
                  aria-current={pessoa.id === aberta ? 'true' : undefined}
                >
                  {souEu ? `${pessoa.nome} (você)` : pessoa.nome}
                </Link>
                {comMovimento && <Movimento linha={linha} />}
                {!resumida && (
                  <small className={estilos.soEstreita}>
                    {contar(exatos, 'exato', 'exatos')}, {contar(certos, 'certo', 'certos')}
                  </small>
                )}
                {bonus_campeao > 0 && <small>Inclui {bonus_campeao} do campeão</small>}
                {premio_centavos && !resumida ? (
                  <small className={estilos.premio}>
                    {homologado_em ? 'Prêmio' : 'Prêmio hoje'} {dinheiro(premio_centavos)}
                  </small>
                ) : null}
              </th>
              {!resumida && (
                <>
                  <td className={estilos.soLarga}>{exatos}</td>
                  <td className={estilos.soLarga}>{certos}</td>
                </>
              )}
              {provisorio && (
                <>
                  {!resumida && <td className={estilos.soLarga}>{numero(linha.definitivos)}</td>}
                  <td>
                    <Provisorios pontos={linha.provisorios + bonus_campeao} />
                  </td>
                </>
              )}
              <td className={estilos.total}>{numero(linha.total)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Provisorios({ pontos }: { pontos: number }) {
  if (pontos === 0) return <span className={estilos.discreto}>0</span>
  return <PlacaPontos situacao_pontos="provisorio" faixa={null} pontos={pontos} />
}

function Movimento({ linha }: { linha: LinhaDoRanking }) {
  const mudou = linha.posicao_definitiva - linha.posicao
  if (mudou === 0) return null
  return (
    <span className={estilos.movimento}>
      , {mudou > 0 ? 'sobe' : 'cai'} {Math.abs(mudou)}
    </span>
  )
}
