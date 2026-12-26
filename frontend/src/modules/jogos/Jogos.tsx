import type { UseQueryResult } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Carregamento } from '../../shared/components/Carregamento'
import { SeletorDeRodada } from '../../shared/components/SeletorDeRodada'
import { quando } from '../../shared/datas'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { lerRodada } from '../../shared/rodada'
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
import { LinhaDoJogo } from './LinhaDoJogo'
import { andamento, separarEmSecoes } from './situacao'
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

  if (secoes.length === 0) return <p style={{ marginTop: 20 }}>Esta rodada ainda não tem jogos.</p>
  return secoes.map(({ titulo, texto, jogos: lista }) => (
    <section key={titulo}>
      <h2>{titulo}</h2>
      {texto && <p className={estilos.explicacao}>{texto}</p>}
      {lista.map((jogo) => (
        <LinhaDoJogo key={jogo.id} jogo={jogo} rodadaDaTela={rodada} />
      ))}
    </section>
  ))
}
