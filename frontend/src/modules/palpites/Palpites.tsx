import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Carregamento } from '../../shared/components/Carregamento'
import { LinkBotao } from '../../shared/components/Botao'
import { SeletorDeRodada } from '../../shared/components/SeletorDeRodada'
import { nomeDoDia } from '../../shared/datas'
import { useAgora } from '../../shared/hooks/useAgora'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { lerRodada, ULTIMA_RODADA } from '../../shared/rodada'
import { useSessao } from '../auth/sessao'
import { AvisoAdiados } from './AvisoAdiados'
import { AvisoNaoSalvos } from './AvisoNaoSalvos'
import { useProximasRodadas, useRodadaDePalpites } from './consultas'
import { useDigitacao } from './digitacao'
import { useSituacaoDosEnvios } from './envio'
import { ForaDoBolao } from './ForaDoBolao'
import { LinhaDePalpite } from './LinhaDePalpite'
import estilos from './Palpites.module.css'
import { PlacaPontos } from './PlacaPontos'
import {
  agruparAbertos,
  agruparFechados,
  comecou,
  contarFeitos,
  placar,
  podeEditar,
} from './rodada'
import { Teclado } from './Teclado'
import type { JogoComPalpite, RodadaDePalpites } from './tipos'

export function Palpites() {
  const { usuario } = useSessao()
  return usuario?.participa === false ? <ForaDoBolao titulo="Palpites" /> : <Rodada />
}

function Rodada() {
  const [parametros, setParametros] = useSearchParams()
  const pedida = lerRodada(parametros.get('rodada'))
  const atual = useRodadaDePalpites(null)
  const naAtual = pedida === null || pedida === atual.data?.rodada
  const daRodada = useRodadaDePalpites(naAtual ? null : pedida)
  const consulta = naAtual ? atual : daRodada
  const dados = consulta.data
  const rodada = pedida ?? atual.data?.rodada ?? null
  useTitulo(rodada ? `Palpites da rodada ${rodada}` : 'Palpites')

  return (
    <>
      <Topo
        titulo="Palpites"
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
      >
        {dados && <Andamento itens={dados.jogos} />}
      </Topo>
      <Conteudo>
        {dados ? (
          <Jogos
            key={dados.rodada}
            dados={dados}
            recebidos={consulta.dataUpdatedAt}
            naAtual={naAtual}
          />
        ) : (
          <Carregamento consulta={consulta} texto="Carregando os palpites…" />
        )}
      </Conteudo>
    </>
  )
}

function Andamento({ itens }: { itens: JogoComPalpite[] }) {
  const { rascunhos } = useSituacaoDosEnvios()
  const { total, feitos } = contarFeitos(itens, rascunhos)
  const iniciados = itens.filter(({ jogo }) => comecou(jogo)).length
  let texto = 'Aberta para palpites'
  if (iniciados > 0) {
    texto = `Parcial: ${iniciados === 1 ? '1 jogo já começou' : `${iniciados} jogos já começaram`}`
  }
  if (total === 0) texto = 'Nenhum jogo aberto para palpite'

  return (
    <>
      <div className={estilos.andamento}>
        <span>{texto}</span>
        {total > 0 && (
          <strong>{feitos === total ? 'Tudo palpitado' : `${feitos} de ${total} feitos`}</strong>
        )}
      </div>
      {total > 0 && (
        <div className={estilos.marcas} aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < feitos ? estilos.feita : undefined} />
          ))}
        </div>
      )}
    </>
  )
}

interface PropsJogos {
  dados: RodadaDePalpites
  /** Quando os dados chegaram, no relógio do aparelho. */
  recebidos: number
  naAtual: boolean
}

function Jogos({ dados, recebidos, naAtual }: PropsJogos) {
  const { rodada, jogos: itens } = dados
  const { rascunhos } = useSituacaoDosEnvios()
  const telaLarga = useTelaLarga()
  // O relógio do aparelho pode estar errado: a contagem usa o do servidor.
  const agora = useAgora() + Date.parse(dados.agora) - recebidos

  const grupos = agruparAbertos(itens, rascunhos)
  const fechados = agruparFechados(itens, rascunhos)
  const editaveis = grupos.flatMap((g) => g.itens).filter((item) => podeEditar(item, rascunhos))
  const digitacao = useDigitacao(editaveis)
  const { escolha, escolhido, digitado } = digitacao
  const teclado = !telaLarga && escolha !== null && escolhido !== undefined

  useEffect(() => {
    if (!teclado || !escolha) return
    document.getElementById(`palpite-${escolha.jogoId}`)?.scrollIntoView({ block: 'nearest' })
  }, [teclado, escolha])

  return (
    <div className={teclado ? `${estilos.colunas} ${estilos.comTeclado}` : estilos.colunas}>
      <div>
        <AvisoNaoSalvos rodada={rodada} />
        {naAtual && <AvisoAdiados rodada={rodada} />}
        {grupos.map(({ titulo, itens: doDia }) => (
          <section key={titulo}>
            <h2 className={estilos.dia}>
              {titulo} <small>Rodada {rodada}</small>
            </h2>
            {doDia.map((item) => {
              const { id } = item.jogo
              return (
                <LinhaDePalpite
                  key={id}
                  item={item}
                  rascunho={rascunhos.get(id)}
                  agora={agora}
                  escolhido={escolha?.jogoId === id ? escolha.lado : null}
                  virou={digitado?.jogoId === id ? digitado.lado : null}
                  aoEscolher={(lado) => digitacao.escolher(id, lado)}
                  aoDigitar={(lado, valor) => digitacao.digitar(item, lado, valor)}
                  aoApagar={(lado) => digitacao.apagar(item, lado)}
                />
              )
            })}
          </section>
        ))}
        {grupos.length > 0 && (
          <p className={estilos.nota}>
            Cada palpite é salvo sozinho e pode mudar até o horário do jogo. Os dos outros aparecem
            quando o jogo começa.
          </p>
        )}
      </div>
      <div>
        {fechados.map(({ titulo, itens: lista }) => (
          <section key={titulo}>
            <h2 className={estilos.secao}>{titulo}</h2>
            {lista.map((item) => (
              <JogoFechado key={item.jogo.id} item={item} />
            ))}
          </section>
        ))}
        {telaLarga ? (
          <ProximasRodadas rodada={rodada} />
        ) : (
          rodada < ULTIMA_RODADA && (
            <div className={estilos.adiantar}>
              <LinkBotao variante="contorno" to={`/palpites?rodada=${rodada + 1}`}>
                Adiantar a rodada {rodada + 1}
              </LinkBotao>
            </div>
          )
        )}
      </div>
      {teclado && (
        <Teclado
          clube={(escolha.lado === 0 ? escolhido.jogo.mandante : escolhido.jogo.visitante).nome}
          aoDigitar={(valor) => digitacao.digitar(escolhido, escolha.lado, valor)}
          aoApagar={() => digitacao.apagar(escolhido, escolha.lado)}
          aoFechar={digitacao.fechar}
        />
      )}
    </div>
  )
}

function JogoFechado({ item }: { item: JogoComPalpite }) {
  const { jogo, palpite } = item
  return (
    <Link to={`/jogos/${jogo.id}`} className={estilos.fechado}>
      <span>
        <strong>
          {jogo.mandante.nome} x {jogo.visitante.nome}
        </strong>
        <small>{palpite ? `Palpite ${placar(palpite)}` : 'Sem palpite'}</small>
      </span>
      {/* Sem palpite e sem placar, não há pontos em disputa. */}
      {(palpite || item.pontos !== null) && <PlacaPontos {...item} />}
    </Link>
  )
}

function ProximasRodadas({ rodada }: { rodada: number }) {
  const { rascunhos } = useSituacaoDosEnvios()
  const proximas = useProximasRodadas(rodada, 3).flatMap(({ data }) => (data ? [data] : []))
  if (proximas.length === 0) return null
  return (
    <section>
      <h2 className={estilos.secao}>Adiantar palpites</h2>
      {proximas.map(({ rodada: numero, jogos }) => {
        const { total, feitos } = contarFeitos(jogos, rascunhos)
        const inicio = jogos.find(({ jogo }) => jogo.palpite_aberto && jogo.inicio)?.jogo.inicio
        return (
          <Link key={numero} to={`/palpites?rodada=${numero}`} className={estilos.fechado}>
            <span>
              <strong>Rodada {numero}</strong>
              <small>
                {inicio ? `Começa ${nomeDoDia(inicio).toLowerCase()}` : 'Data a definir'}
              </small>
            </span>
            {total > 0 && `${feitos} de ${total}`}
          </Link>
        )
      })}
    </section>
  )
}
