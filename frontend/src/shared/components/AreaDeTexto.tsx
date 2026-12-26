import { useId, type ComponentProps } from 'react'
import estilos from './Campo.module.css'

interface Props extends ComponentProps<'textarea'> {
  rotulo: string
  dica?: string
  erro?: string
}

/** Campo de texto com mais de uma linha. */
export function AreaDeTexto({ rotulo, dica, erro, ...resto }: Props) {
  const id = useId()
  // O erro ocupa o lugar da dica.
  const apoio = erro || dica
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <div className={estilos.caixa}>
        <textarea
          {...resto}
          id={id}
          aria-invalid={Boolean(erro)}
          aria-describedby={apoio && `${id}-apoio`}
        />
      </div>
      {apoio && (
        <p id={`${id}-apoio`} className={erro ? estilos.erro : estilos.dica}>
          {apoio}
        </p>
      )}
    </div>
  )
}
