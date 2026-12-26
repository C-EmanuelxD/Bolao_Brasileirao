import { useEffect, useState } from 'react'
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
import { AvisoNaoSalvos } from './AvisoNaoSalvos'
import { useProximasRodadas, useRodadaDePalpites } from './consultas'
import { useEnvio, useSituacaoDosEnvios, type Gols } from './envio'
import { ForaDoBolao } from './ForaDoBolao'
import { LinhaDePalpite } from './LinhaDePalpite'
import estilos from './Palpites.module.css'
import { PlacaPontos } from './PlacaPontos'
import {
  agruparAbertos,
  agruparFechados,
  comecou,
  contarFeitos,
  golsNaTela,
  idDoGol,
  placar,
  podeEditar,
  type Lado,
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
          <Jogos key={dados.rodada} dados={dados} recebidos={consulta.dataUpdatedAt} />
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

interface Escolha {
  jogoId: number
  lado: Lado
}

interface PropsJogos {
  dados: RodadaDePalpites
  /** Quando os dados chegaram, no relógio do aparelho. */
  recebidos: number
}

function Jogos({ dados, recebidos }: PropsJogos) {
  const { rodada, jogos: itens } = dados
  const envio = useEnvio()
  const { rascunhos } = useSituacaoDosEnvios()
  const telaLarga = useTelaLarga()
  // O relógio do aparelho pode estar errado: a contagem usa o do servidor.
  const agora = useAgora() + Date.parse(dados.agora) - recebidos
  const [escolha, setEscolha] = useState<Escolha | null>(null)
  const [digitado, setDigitado] = useState<Escolha | null>(null)

  const grupos = agruparAbertos(itens, rascunhos)
  const fechados = agruparFechados(itens, rascunhos)
  const editaveis = grupos.flatMap((g) => g.itens).filter((item) => podeEditar(item, rascunhos))
  const escolhido = editaveis.find(({ jogo }) => jogo.id === escolha?.jogoId)
  const teclado = !telaLarga && escolha !== null && escolhido !== undefined

  useEffect(() => {
    if (!teclado || !escolha) return
    document.getElementById(`palpite-${escolha.jogoId}`)?.scrollIntoView({ block: 'nearest' })
  }, [teclado, escolha])

  function ir(proxima: Escolha | null) {
    setEscolha(proxima)
    // Só leva o foco para quem está digitando nos campos, e não no teclado da tela.
    if (proxima && document.activeElement?.id.startsWith('gol-')) {
      requestAnimationFrame(() =>
        document.getElementById(idDoGol(proxima.jogoId, proxima.lado))?.focus(),
      )
    }
  }

  function gravar(item: JogoComPalpite, lado: Lado, valor: number | null): Gols {
    const antes = golsNaTela(item, rascunhos.get(item.jogo.id))
    const gols: Gols = lado === 0 ? [valor, antes[1]] : [antes[0], valor]
    envio.mudar(item.jogo, gols, item.palpite)
    return gols
  }

  function digitar(item: JogoComPalpite, lado: Lado, valor: number) {
    const jogoId = item.jogo.id
    const gols = gravar(item, lado, valor)
    setDigitado({ jogoId, lado })
    if (lado === 0) {
      ir({ jogoId, lado: 1 })
      return
    }
    // Próximo jogo com lugar vazio, começando pelo seguinte e dando a volta na lista.
    const posicao = editaveis.findIndex(({ jogo }) => jogo.id === jogoId)
    for (let passo = 1; passo <= editaveis.length; passo++) {
      const outro = editaveis[(posicao + passo) % editaveis.length]
      const dele = outro.jogo.id === jogoId ? gols : golsNaTela(outro, rascunhos.get(outro.jogo.id))
      const vazio = dele.indexOf(null)
      if (vazio >= 0) {
        ir({ jogoId: outro.jogo.id, lado: vazio as Lado })
        return
      }
    }
    ir(null)
  }

  function apagar(item: JogoComPalpite, lado: Lado) {
    const atual = golsNaTela(item, rascunhos.get(item.jogo.id))
    // Lugar já vazio: apaga o último número digitado.
    if (atual[lado] === null && digitado) {
      const anterior = editaveis.find(({ jogo }) => jogo.id === digitado.jogoId)
      if (anterior) {
        gravar(anterior, digitado.lado, null)
        ir(digitado)
      }
    } else {
      gravar(item, lado, null)
    }
    setDigitado(null)
  }

  return (
    <div className={teclado ? `${estilos.colunas} ${estilos.comTeclado}` : estilos.colunas}>
      <div>
        <AvisoNaoSalvos rodada={rodada} />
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
                  aoEscolher={(lado) => {
                    setEscolha({ jogoId: id, lado })
                    setDigitado(null)
                  }}
                  aoDigitar={(lado, valor) => digitar(item, lado, valor)}
                  aoApagar={(lado) => apagar(item, lado)}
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
          aoDigitar={(valor) => digitar(escolhido, escolha.lado, valor)}
          aoApagar={() => apagar(escolhido, escolha.lado)}
          aoFechar={() => {
            document.getElementById(idDoGol(escolha.jogoId, escolha.lado))?.focus()
            setEscolha(null)
          }}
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
              <small>{inicio ? `Começa ${nomeDoDia(inicio).toLowerCase()}` : 'Data a definir'}</small>
            </span>
            {total > 0 && `${feitos} de ${total}`}
          </Link>
        )
      })}
    </section>
  )
}
