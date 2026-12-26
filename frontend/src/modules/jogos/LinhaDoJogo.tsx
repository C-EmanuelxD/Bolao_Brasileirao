import { Link } from 'react-router-dom'
import { dia, hora } from '../../shared/datas'
import estilos from './LinhaDoJogo.module.css'
import { minuto, temPlacar } from './situacao'
import type { Jogo } from './tipos'

interface Props {
  jogo: Jogo
  /** Rodada aberta na tela. Jogos de outra rodada mostram a de origem. */
  rodadaDaTela: number
}

export function LinhaDoJogo({ jogo, rodadaDaTela }: Props) {
  const mostrarRodada = jogo.rodada !== rodadaDaTela || jogo.foi_adiado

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
        <Situacao jogo={jogo} />
        {mostrarRodada && <span>Rodada {jogo.rodada}</span>}
        {jogo.cancelamento_pendente && (
          <span className={estilos.alerta}>Cancelamento a confirmar</span>
        )}
      </div>
    </Link>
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
