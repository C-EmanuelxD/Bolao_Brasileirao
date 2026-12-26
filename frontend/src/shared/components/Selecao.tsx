import { useId, type SelectHTMLAttributes } from 'react'
import estilos from './Campo.module.css'

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  rotulo: string
}

export function Selecao({ rotulo, ...resto }: Props) {
  const id = useId()
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <div className={estilos.caixa}>
        <select {...resto} id={id} />
      </div>
    </div>
  )
}
