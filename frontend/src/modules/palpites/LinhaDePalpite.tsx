import { Botao } from '../../shared/components/Botao'
import { hora } from '../../shared/datas'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { BotaoDoGol } from './BotaoDoGol'
import { useEnvio, type Rascunho } from './envio'
import estilos from './LinhaDePalpite.module.css'
import { descreverPrazo, golsNaTela, idDoGol, placar, type Lado } from './rodada'
import type { JogoComPalpite } from './tipos'

interface Props {
  item: JogoComPalpite
  rascunho: Rascunho | undefined
  /** Hora do servidor. */
  agora: number
  /** Mostra também o dia, onde a lista não é separada por dia. */
  comDia?: boolean
  escolhido: Lado | null
  /** Lado que acabou de receber um número. */
  virou: Lado | null
  aoEscolher: (lado: Lado) => void
  aoDigitar: (lado: Lado, gols: number) => void
  aoApagar: (lado: Lado) => void
}

export function LinhaDePalpite({
  item,
  rascunho,
  agora,
  comDia = false,
  escolhido,
  virou,
  aoEscolher,
  aoDigitar,
  aoApagar,
}: Props) {
  const telaLarga = useTelaLarga()
  const { jogo } = item
  const gols = golsNaTela(item, rascunho)
  const fechado = rascunho?.estado === 'recusado'
  const prazo = descreverPrazo(jogo, agora, comDia)
  const situacao = descreverSituacao(item, rascunho)
  const semPalpite = gols[0] === null || gols[1] === null

  function gol(lado: Lado) {
    const valor = gols[lado]
    const clube = (lado === 0 ? jogo.mandante : jogo.visitante).nome
    const classes = [estilos.gol]
    if (fechado) classes.push(estilos.fechado)
    else if (escolhido === lado) classes.push(estilos.escolhido)
    else if (rascunho?.falhou || rascunho?.estado === 'invalido') classes.push(estilos.falhou)
    else if (valor === null) classes.push(estilos.vazio)

    // No computador, um campo comum.
    if (telaLarga) {
      return (
        <input
          id={idDoGol(jogo.id, lado)}
          className={classes.join(' ')}
          onFocus={() => !fechado && aoEscolher(lado)}
          aria-label={`Gols de ${clube}`}
          inputMode="numeric"
          autoComplete="off"
          value={valor ?? ''}
          readOnly={fechado}
          onSelect={(evento) => evento.currentTarget.select()}
          onChange={(evento) => {
            const digito = evento.target.value.replace(/\D/g, '').slice(-1)
            if (digito) aoDigitar(lado, Number(digito))
            else aoApagar(lado)
          }}
        />
      )
    }
    return (
      <BotaoDoGol
        jogo={jogo}
        lado={lado}
        valor={valor}
        escolhido={escolhido === lado}
        fechado={fechado}
        className={classes.join(' ')}
        classeDoNumero={virou === lado ? estilos.virou : undefined}
        aoEscolher={aoEscolher}
        aoDigitar={aoDigitar}
        aoApagar={aoApagar}
      />
    )
  }

  return (
    <div className={estilos.linha} id={`palpite-${jogo.id}`}>
      <div className={estilos.alto}>
        <span className={prazo.urgente && semPalpite ? estilos.alerta : undefined}>
          {fechado && jogo.inicio && !comDia ? hora(jogo.inicio) : prazo.texto}
        </span>
        <span className={estilos[situacao.tom]}>{situacao.texto}</span>
      </div>
      <div className={estilos.confronto}>
        <span className={estilos.clube}>{jogo.mandante.nome}</span>
        {gol(0)}
        <span className={estilos.x}>x</span>
        {gol(1)}
        <span className={estilos.clube}>{jogo.visitante.nome}</span>
      </div>
      {rascunho && <Explicacao rascunho={rascunho} />}
    </div>
  )
}

type Tom = 'alerta' | 'salvo' | 'encerrado' | 'salvando'

function descreverSituacao(
  { palpite }: JogoComPalpite,
  rascunho: Rascunho | undefined,
): { texto: string; tom: Tom } {
  if (!rascunho) {
    return palpite ? { texto: 'Salvo', tom: 'salvo' } : { texto: 'Sem palpite', tom: 'alerta' }
  }
  switch (rascunho.estado) {
    case 'recusado':
      return { texto: 'Prazo encerrado', tom: 'encerrado' }
    case 'conflito':
      return { texto: 'Mudou em outro aparelho', tom: 'alerta' }
    case 'invalido':
      return { texto: 'Não salvo', tom: 'alerta' }
    case 'incompleto':
      return rascunho.gols.every((gols) => gols === null) && !rascunho.noServidor
        ? { texto: 'Sem palpite', tom: 'alerta' }
        : { texto: 'Falta um placar', tom: 'alerta' }
    default:
      return rascunho.falhou
        ? { texto: 'Não salvo', tom: 'alerta' }
        : { texto: 'Salvando…', tom: 'salvando' }
  }
}

function Explicacao({ rascunho }: { rascunho: Rascunho }) {
  const envio = useEnvio()
  const { jogoId, estado, falhou, mensagem, noServidor, gols } = rascunho

  if (estado === 'recusado') {
    return (
      <div className={estilos.nota} role="alert">
        O prazo acabou antes de o palpite ser salvo.{' '}
        {noServidor ? `Vale ${placar(noServidor)}.` : 'Este jogo ficou sem palpite.'}{' '}
        <Botao variante="texto" onClick={() => envio.descartar(jogoId)}>
          Entendi
        </Botao>
      </div>
    )
  }
  if (estado === 'conflito' && noServidor) {
    const daqui = gols.every((valor) => valor !== null)
    return (
      <div className={estilos.nota} role="alert">
        Seu palpite foi mudado para {placar(noServidor)} em outro aparelho. Até você escolher, vale{' '}
        {placar(noServidor)}.
        <div className={estilos.escolha}>
          <Botao variante="contorno" onClick={() => envio.escolher(jogoId, 'outro')}>
            Ficar com {placar(noServidor)}
          </Botao>
          {daqui && (
            <Botao variante="contorno" onClick={() => envio.escolher(jogoId, 'este')}>
              Usar {gols[0]} x {gols[1]}
            </Botao>
          )}
        </div>
      </div>
    )
  }
  if (estado === 'invalido') return <p className={estilos.nota}>{mensagem}</p>
  if (noServidor && estado === 'incompleto') {
    return <p className={estilos.nota}>Continua valendo {placar(noServidor)}.</p>
  }
  if (noServidor && falhou) {
    return <p className={estilos.nota}>Antes estava salvo {placar(noServidor)}.</p>
  }
  return null
}
