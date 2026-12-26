import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { ULTIMA_RODADA } from '../../shared/rodada'
import { BotaoDoGol } from '../palpites/BotaoDoGol'
import { useDigitacao } from '../palpites/digitacao'
import { useSituacaoDosEnvios, type Rascunho } from '../palpites/envio'
import { golsNaTela, idDoGol, type Lado } from '../palpites/rodada'
import { Teclado } from '../palpites/Teclado'
import type { JogoComPalpite } from '../palpites/tipos'
import type { PropsDoDestaque } from './Destaque'
import estilos from './Inicio.module.css'
import { faltamPalpites, tituloDoJogo } from './textos'
import { tituloSemVazios } from './titulo'

/** No celular, um jogo por vez. Ao terminar um, aparece o próximo sem palpite. */
export function DestaqueEstreito(props: PropsDoDestaque & { alto: ReactNode }) {
  const { editaveis, faltam, agora, alto } = props
  const { rascunhos } = useSituacaoDosEnvios()
  const digitacao = useDigitacao(editaveis)
  const { escolha, escolhido, digitado } = digitacao
  const titulo = useRef<HTMLHeadingElement>(null)
  const golsDe = (item: JogoComPalpite) => golsNaTela(item, rascunhos.get(item.jogo.id))
  const atual = escolhido ?? editaveis.find((item) => golsDe(item).includes(null))
  const teclado = escolha !== null && escolhido !== undefined

  const eraTeclado = useRef(false)
  useEffect(() => {
    if (teclado) {
      // O jogo da tela troca: o foco acompanha o lugar que espera o número.
      const foco = document.activeElement
      if (foco === document.body || foco?.id.startsWith('gol-')) {
        document.getElementById(idDoGol(escolha.jogoId, escolha.lado))?.focus()
      }
    } else if (eraTeclado.current && document.activeElement === document.body) {
      // O último palpite fecha o teclado, e a tecla que tinha o foco some.
      titulo.current?.focus()
    }
    eraTeclado.current = teclado
  }, [teclado, escolha])

  const ultimo = editaveis.find(({ jogo }) => jogo.id === digitado?.jogoId)
  // Com o teclado fechado e palpites por fazer, vale mais dizer quantos faltam.
  const recado =
    (teclado || !atual) &&
    ultimo &&
    ultimo !== atual &&
    descreverEnvio(ultimo, rascunhos.get(ultimo.jogo.id))

  function placa(item: JogoComPalpite, lado: Lado) {
    const valor = golsDe(item)[lado]
    const marcado = escolha?.jogoId === item.jogo.id && escolha.lado === lado
    const virou = digitado?.jogoId === item.jogo.id && digitado.lado === lado
    let classe = estilos.gol
    if (marcado) classe += ` ${estilos.escolhido}`
    else if (valor === null) classe += ` ${estilos.vazio}`
    return (
      <BotaoDoGol
        jogo={item.jogo}
        lado={lado}
        valor={valor}
        escolhido={marcado}
        className={classe}
        classeDoNumero={virou ? estilos.virou : undefined}
        aoEscolher={(l) => digitacao.escolher(item.jogo.id, l)}
        aoDigitar={(l, gols) => digitacao.digitar(item, l, gols)}
        aoApagar={(l) => digitacao.apagar(item, l)}
      />
    )
  }

  return (
    <header className={estilos.destaque}>
      {alto}
      <h1 ref={titulo} tabIndex={-1}>
        {atual ? tituloDoJogo(atual.jogo, agora) : tituloSemVazios(props)}
      </h1>
      {atual ? (
        <>
          <div className={estilos.confronto}>
            <span>{atual.jogo.mandante.nome}</span>
            {placa(atual, 0)}
            {placa(atual, 1)}
            <span>{atual.jogo.visitante.nome}</span>
          </div>
          {!teclado && (
            <Botao
              variante="contorno"
              onClick={() => digitacao.escolher(atual.jogo.id, golsDe(atual)[0] === null ? 0 : 1)}
            >
              Palpitar
            </Botao>
          )}
        </>
      ) : (
        <SemVazios {...props} />
      )}
      <div className={estilos.rodape}>
        <span>{recado || (faltam > 0 && `${faltamPalpites(faltam)} na rodada`)}</span>
        <Link to="/palpites">
          {atual || editaveis.length === 0 ? 'Ver rodada' : 'Rever palpites'}
        </Link>
      </div>
      {teclado && (
        <Teclado
          clube={(escolha.lado === 0 ? escolhido.jogo.mandante : escolhido.jogo.visitante).nome}
          aoDigitar={(valor) => digitacao.digitar(escolhido, escolha.lado, valor)}
          aoApagar={() => digitacao.apagar(escolhido, escolha.lado)}
          aoFechar={digitacao.fechar}
        />
      )}
    </header>
  )
}

/** Todos os lugares preenchidos, ou nenhum jogo aberto. */
export function SemVazios({ rodada, editaveis }: PropsDoDestaque) {
  if (editaveis.length > 0) {
    return <p>Você pode mudar cada palpite até o horário do jogo.</p>
  }
  return (
    <>
      <p>Nenhum palpite aberto nesta rodada.</p>
      {rodada < ULTIMA_RODADA && (
        <LinkBotao variante="contorno" to={`/palpites?rodada=${rodada + 1}`}>
          Adiantar a rodada {rodada + 1}
        </LinkBotao>
      )}
    </>
  )
}

/** "Salvo: Bahia 2 x 1 São Paulo". Só diz que salvou depois da resposta do servidor. */
function descreverEnvio(item: JogoComPalpite, rascunho: Rascunho | undefined): string | null {
  const [a, b] = golsNaTela(item, rascunho)
  if (a === null || b === null) return null
  const texto = `${item.jogo.mandante.nome} ${a} x ${b} ${item.jogo.visitante.nome}`
  if (!rascunho) return `Salvo: ${texto}`
  const salvando = !rascunho.falhou && ['aguardando', 'salvando'].includes(rascunho.estado)
  return salvando ? `Salvando ${texto}…` : `Não salvo: ${texto}`
}
