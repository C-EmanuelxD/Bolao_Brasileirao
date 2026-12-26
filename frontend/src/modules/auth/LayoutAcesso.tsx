import type { ReactNode } from 'react'
import { Placa } from '../../shared/components/Placa'
import estilos from './LayoutAcesso.module.css'

interface Props {
  titulo: string
  texto?: string
  children: ReactNode
}

/** Telas de quem ainda não entrou: faixa azul no alto ou, no computador, à esquerda. */
export function LayoutAcesso({ titulo, texto, children }: Props) {
  return (
    <div className={estilos.tela}>
      <header className={estilos.topo}>
        <Placa texto="2027" />
        <h1 tabIndex={-1}>{titulo}</h1>
        {texto && <p>{texto}</p>}
      </header>
      <main className={estilos.conteudo}>{children}</main>
    </div>
  )
}

export function Nota({ children }: { children: ReactNode }) {
  return <p className={estilos.nota}>{children}</p>
}
