import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icone } from './Icone'
import estilos from './Voltar.module.css'

/** Volta à tela anterior. "para" vale quando o site foi aberto direto nesta tela. */
export function Voltar({ para }: { para: string }) {
  const navegar = useNavigate()
  function voltar(evento: MouseEvent) {
    // O roteador numera as telas visitadas. Na primeira, não há aonde voltar.
    const { idx } = (window.history.state ?? {}) as { idx?: number }
    if (!idx) return
    evento.preventDefault()
    void navegar(-1)
  }
  return (
    <Link to={para} aria-label="Voltar" className={estilos.voltar} onClick={voltar}>
      <Icone nome="anterior" />
    </Link>
  )
}
