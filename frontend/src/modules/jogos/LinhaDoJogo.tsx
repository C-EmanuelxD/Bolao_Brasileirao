import { Link } from 'react-router-dom'
import { dia, hora } from '../../shared/datas'
import { PlacaPontos } from '../palpites/PlacaPontos'
import { placar } from '../palpites/rodada'
import type { JogoComPalpite } from '../palpites/tipos'
import estilos from './LinhaDoJogo.module.css'
import { minuto, temPlacar } from './situacao'
import type { Jogo } from './tipos'

export interface MeuPalpite {
  item: JogoComPalpite
  /** Digitado neste aparelho e ainda não confirmado pelo servidor. */
  naoSalvo: boolean
}

interface Props {
  jogo: Jogo
  /** Rodada aberta na tela. Jogos de outra rodada mostram a de origem. */
  rodadaDaTela: number
  /** Ausente para quem só organiza e enquanto os palpites não chegam. */
  meu?: MeuPalpite
  /** O máximo de pontos de um jogo. */
  maximo: number | null
}

export function LinhaDoJogo({ jogo, rodadaDaTela, meu, maximo }: Props) {
  const mostrarRodada = jogo.rodada !== rodadaDaTela || jogo.foi_adiado
  // O que os jogos comuns ainda podem dar já está no resumo, no alto da lista.
  const comPlaca = jogo.estado !== 'agendado' || jogo.foi_adiado

  return (
    <Link to={`/jogos/${jogo.id}`} className={estilos.linha}>
      <div className={estilos.confronto}>
        <span className={estilos.clube}>{jogo.mandante.nome}</span>
        {temPlacar(jogo) ? (
          <span className={estilos.placar}>
            <span className={estilos.gols}>{jogo.gols_mandante}</span>
            <span className="so-leitor"> x </span>
            <span className={estilos.gols}>{jogo.gols_visitante}</span>
          </span>
        ) : (
          <Horario jogo={jogo} />
        )}
        <span className={estilos.clube}>{jogo.visitante.nome}</span>
      </div>
      <div className={estilos.situacao}>
        <div>
          <Situacao jogo={jogo} />
          {mostrarRodada && <span>Rodada {jogo.rodada}</span>}
          {jogo.corrigido && <span>Corrigido</span>}
          {jogo.cancelamento_pendente && (
            <span className={estilos.alerta}>Cancelamento a confirmar</span>
          )}
        </div>
        {meu && <Palpite {...meu} />}
        {meu && comPlaca && valeMostrar(meu.item) && <PlacaPontos {...meu.item} ate={maximo} />}
      </div>
    </Link>
  )
}

/** Sem palpite e com o prazo encerrado, não há mais pontos em disputa. */
function valeMostrar({ palpite, pontos, jogo, situacao_pontos }: JogoComPalpite): boolean {
  return (
    palpite !== null || pontos !== null || jogo.palpite_aberto || situacao_pontos === 'sem_pontos'
  )
}

function Palpite({ item, naoSalvo }: MeuPalpite) {
  if (naoSalvo) return <span className={estilos.alerta}>Palpite não salvo</span>
  if (item.palpite) return <span>Palpite {placar(item.palpite)}</span>
  // Só chama a atenção se ainda der tempo de palpitar.
  return (
    <span className={item.jogo.palpite_aberto ? estilos.alerta : estilos.discreto}>
      Sem palpite
    </span>
  )
}

function Horario({ jogo }: { jogo: Jogo }) {
  if (jogo.estado === 'cancelado') return <span className={estilos.horario}>x</span>
  if (!jogo.inicio) return <span className={estilos.horario}>Data a definir</span>
  return (
    <span className={estilos.horario}>
      {/* Fora da lista de adiados, o dia já está no título da seção. */}
      {jogo.foi_adiado && <small>{dia(jogo.inicio)}</small>}
      {hora(jogo.inicio)}
    </span>
  )
}

function Situacao({ jogo }: { jogo: Jogo }) {
  switch (jogo.estado) {
    case 'ao_vivo':
      return <span className={estilos.aoVivo}>{minuto(jogo) ?? 'Ao vivo'}</span>
    case 'intervalo':
      return <span className={estilos.aoVivo}>Intervalo</span>
    case 'interrompido':
      return (
        <span className={estilos.alerta}>
          {minuto(jogo) ? `Parou, ${minuto(jogo)}` : 'Interrompido'}
        </span>
      )
    case 'atrasado':
      return <span className={estilos.alerta}>Atrasado</span>
    case 'encerrado':
      return <span>{jogo.inicio ? dia(jogo.inicio) : 'Encerrado'}</span>
    default:
      return null
  }
}
