import type { ReactNode } from 'react'
import estilos from './Aviso.module.css'

interface Props {
  tipo: 'erro' | 'alerta' | 'sucesso'
  children: ReactNode
}

export function Aviso({ tipo, children }: Props) {
  return (
    <p role={tipo === 'erro' ? 'alert' : 'status'} className={`${estilos.aviso} ${estilos[tipo]}`}>
      {children}
    </p>
  )
}
