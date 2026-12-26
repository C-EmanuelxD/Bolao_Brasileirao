import type { ReactNode } from 'react'
import { Voltar } from '../components/Voltar'
import estilos from './Topo.module.css'

interface Props {
  titulo: string
  /** As telas do administrador têm o alto escuro. */
  tom?: 'bolao' | 'administracao'
  /** Mostra o botão Voltar. */
  voltarPara?: string
  /** Fica à direita do título. */
  acao?: ReactNode
  texto?: ReactNode
  children?: ReactNode
}

export function Topo({ titulo, tom = 'bolao', voltarPara, acao, texto, children }: Props) {
  return (
    <header className={tom === 'bolao' ? estilos.topo : `${estilos.topo} ${estilos.administracao}`}>
      <div className={estilos.linha}>
        {voltarPara && <Voltar para={voltarPara} />}
        <h1 tabIndex={-1}>{titulo}</h1>
        {acao}
      </div>
      {texto && <p>{texto}</p>}
      {children}
    </header>
  )
}

export function Conteudo({ children }: { children: ReactNode }) {
  return <div className={estilos.conteudo}>{children}</div>
}
