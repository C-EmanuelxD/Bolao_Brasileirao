import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import estilos from './Painel.module.css'

interface Props {
  titulo: string
  aoFechar: () => void
  /** Durante um envio, o painel não fecha com Esc. */
  ocupado?: boolean
  children: ReactNode
}

/** Folha que sobe de baixo no celular e fica no centro no computador. */
export function Painel({ titulo, aoFechar, ocupado = false, children }: Props) {
  const id = useId()
  const painel = useRef<HTMLDialogElement>(null)
  const cabecalho = useRef<HTMLHeadingElement>(null)

  // Fechar antes de sair da página devolve o foco ao botão que abriu o painel.
  useLayoutEffect(() => {
    const dialogo = painel.current
    dialogo?.showModal()
    cabecalho.current?.focus()
    return () => dialogo?.close()
  }, [])

  function tecla(evento: KeyboardEvent) {
    if (evento.key !== 'Escape') return
    evento.preventDefault()
    if (!ocupado) aoFechar()
  }

  return (
    <dialog
      ref={painel}
      className={estilos.painel}
      aria-labelledby={id}
      onKeyDown={tecla}
      // O gesto de voltar do Android também pede para fechar.
      onCancel={(evento) => {
        evento.preventDefault()
        if (!ocupado) aoFechar()
      }}
    >
      <h2 ref={cabecalho} id={id} tabIndex={-1}>
        {titulo}
      </h2>
      {children}
    </dialog>
  )
}

export function Pessoa({ nome, email }: { nome: string; email: string }) {
  return (
    <div className={estilos.pessoa}>
      <strong>{nome}</strong>
      {email}
    </div>
  )
}

export function BotoesDoPainel({ children }: { children: ReactNode }) {
  return <div className={estilos.botoes}>{children}</div>
}
