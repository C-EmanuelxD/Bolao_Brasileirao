import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Icone } from './Icone'
import estilos from './Voltar.module.css'

/** Volta à tela anterior. "para" vale quando o site foi aberto direto nesta tela. */
export function Voltar({ para }: { para: string }) {
  const navegar = useNavigate()
  const { key } = useLocation()
  function voltar(evento: MouseEvent) {
    if (key === 'default') return
    evento.preventDefault()
    void navegar(-1)
  }
  return (
    <Link to={para} aria-label="Voltar" className={estilos.voltar} onClick={voltar}>
      <Icone nome="anterior" />
    </Link>
  )
}
