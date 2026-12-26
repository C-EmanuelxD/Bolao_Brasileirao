import type { UseQueryResult } from '@tanstack/react-query'
import { Fragment } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Aviso } from '../../shared/components/Aviso'
import { Carregamento } from '../../shared/components/Carregamento'
import { SeletorDeRodada } from '../../shared/components/SeletorDeRodada'
import { quando } from '../../shared/datas'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { lerRodada } from '../../shared/rodada'
import { useSessao } from '../auth/sessao'
import { usePalpitesDasRodadas } from '../palpites/consultas'
import { naoSalvo, useSituacaoDosEnvios } from '../palpites/envio'
import { LegendaDasPlacas, PlacaPontos } from '../palpites/PlacaPontos'
import { useRegras } from '../regras/consultas'
import { maximoPorJogo } from '../regras/faixas'
import { Abas } from './Abas'
import { AvisoPlacaresParados } from './AvisoPlacaresParados'
import {
  useAdiados,
  useJogosAoVivo,
  useJogosDaRodada,
  useRodadaAtual,
  useSincronizacao,
} from './consultas'
import estilos from './Jogos.module.css'
import { LinhaDoJogo, type MeuPalpite } from './LinhaDoJogo'
import { andamento, porComecar, separarEmSecoes } from './situacao'
import { TabelaClassificacao } from './TabelaClassificacao'
import type { Jogo } from './tipos'

export function Jogos() {
  const [parametros, setParametros] = useSearchParams()
  const pedida = lerRodada(parametros.get('rodada'))
  const atual = useRodadaAtual()
  const rodada = pedida ?? atual.data?.rodada ?? null
  // Os jogos da rodada atual já vêm com ela.
  const naAtual = pedida === null || pedida === atual.data?.rodada
  const daRodada = useJogosDaRodada(pedida ?? 1, !naAtual)
  const jogos = naAtual ? atual.data?.jogos : daRodada.data
  const consulta: UseQueryResult<unknown> = naAtual ? atual : daRodada

  const sincronizacao = useSincronizacao()
  const ultima = sincronizacao.data?.ultima_atualizacao
  const telaLarga = useTelaLarga()
  useTitulo(rodada ? `Rodada ${rodada}` : 'Jogos')

  return (
    <>
      <Topo
        titulo="Jogos"
        acao={
          rodada && (
            <SeletorDeRodada
              rodada={rodada}
              aoMudar={(nova) =>
                setParametros(nova === atual.data?.rodada ? {} : { rodada: String(nova) }, {
                  replace: true,
                })
              }
            />
          )
        }
        texto={
          jogos && `${andamento(jogos)}${ultima ? ` Atualizado ${quando(ultima)}` : ''}`
        }
      >
        {!telaLarga && <Abas />}
      </Topo>
      <Conteudo>
        <AvisoPlacaresParados />
        <div className={estilos.colunas}>
          <div>
            {jogos && rodada ? (
              <Secoes rodada={rodada} jogos={jogos} naAtual={rodada === atual.data?.rodada} />
            ) : (
              <Carregamento consulta={consulta} texto="Carregando os jogos…" />
            )}
          </div>
          {telaLarga && (
            <section className={estilos.lateral}>
              <h2>Classificação do Brasileirão</h2>
              <TabelaClassificacao />
            </section>
          )}
        </div>
      </Conteudo>
    </>
  )
}

interface PropsSecoes {
  rodada: number
  jogos: Jogo[]
  naAtual: boolean
}

function Secoes({ rodada, jogos, naAtual }: PropsSecoes) {
  const adiados = useAdiados()
  const aoVivo = useJogosAoVivo()
  const secoes = separarEmSecoes({
    rodada,
    jogos,
    adiados: adiados.data ?? [],
    outrosAoVivo: naAtual ? (aoVivo.data ?? []).filter((jogo) => jogo.rodada !== rodada) : [],
  })

  const participa = useSessao().usuario?.participa !== false
  const { rascunhos } = useSituacaoDosEnvios()
  const palpites = usePalpitesDasRodadas(
    secoes.flatMap((secao) => secao.jogos.map((jogo) => jogo.rodada)),
    participa,
  )
  const maximo = maximoPorJogo(useRegras().data)

  function meu(jogo: Jogo): MeuPalpite | undefined {
    const item = participa ? palpites.porJogo.get(jogo.id) : undefined
    const rascunho = rascunhos.get(jogo.id)
    return item && { item, naoSalvo: rascunho !== undefined && naoSalvo(rascunho) }
  }

  const faltam = jogos.filter(porComecar)
  // Sem palpite e com o prazo encerrado, o jogo não dá mais pontos.
  const emDisputa = faltam.filter((jogo) => {
    const item = meu(jogo)?.item
    return item && (item.palpite || item.jogo.palpite_aberto)
  }).length
  const primeiraPorVir = secoes.find((secao) => secao.porVir)

  if (secoes.length === 0) return <p style={{ marginTop: 20 }}>Esta rodada ainda não tem jogos.</p>
  return (
    <>
      {palpites.falhou && (
        <Aviso tipo="alerta">
          Não deu para carregar todos os seus palpites. Vamos tentar de novo sozinhos.
        </Aviso>
      )}
      {palpites.porJogo.size > 0 && <LegendaDasPlacas />}
      {secoes.map((secao) => (
        <Fragment key={secao.titulo}>
          {secao === primeiraPorVir && faltam.length > 0 && (
            <div className={estilos.faltam}>
              <strong>
                {faltam.length === 1
                  ? '1 jogo ainda não começou'
                  : `${faltam.length} jogos ainda não começaram`}
              </strong>
              {maximo !== null && emDisputa > 0 && (
                <PlacaPontos
                  situacao_pontos="a_disputar"
                  faixa={null}
                  pontos={null}
                  ate={maximo * emDisputa}
                />
              )}
            </div>
          )}
          <section>
            <h2>{secao.titulo}</h2>
            {secao.texto && <p className={estilos.explicacao}>{secao.texto}</p>}
            {secao.jogos.map((jogo) => (
              <LinhaDoJogo
                key={jogo.id}
                jogo={jogo}
                rodadaDaTela={rodada}
                meu={meu(jogo)}
                maximo={maximo}
              />
            ))}
          </section>
        </Fragment>
      ))}
    </>
  )
}
