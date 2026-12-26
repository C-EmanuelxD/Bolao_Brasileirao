import type { ButtonHTMLAttributes, MouseEvent } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import estilos from './Botao.module.css'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'principal' | 'contorno' | 'perigo' | 'texto'
  /** Texto exibido durante o envio. Enquanto existir, o botão não responde. */
  ocupado?: string | false
}

const classes = {
  principal: estilos.botao,
  contorno: `${estilos.botao} ${estilos.contorno}`,
  perigo: `${estilos.botao} ${estilos.perigo}`,
  texto: estilos.texto,
}

export function Botao({
  variante = 'principal',
  ocupado = false,
  type = 'button',
  onClick,
  children,
  ...resto
}: Props) {
  function clicar(evento: MouseEvent<HTMLButtonElement>) {
    if (ocupado) evento.preventDefault()
    else onClick?.(evento)
  }
  // aria-disabled no lugar de disabled: o botão não perde o foco durante o envio.
  return (
    <button
      {...resto}
      type={type}
      className={classes[variante]}
      aria-disabled={Boolean(ocupado)}
      onClick={clicar}
    >
      {ocupado || children}
    </button>
  )
}

export function LinkBotao({
  variante = 'principal',
  ...resto
}: LinkProps & Pick<Props, 'variante'>) {
  return <Link {...resto} className={classes[variante]} />
}
