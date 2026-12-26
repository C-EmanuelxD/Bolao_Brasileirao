import { useId, useState, type InputHTMLAttributes } from 'react'
import estilos from './Campo.module.css'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string
  dica?: string
  erro?: string
}

export function Campo({ rotulo, dica, erro, type = 'text', ...resto }: Props) {
  const id = useId()
  const [visivel, setVisivel] = useState(false)
  const senha = type === 'password'
  // O erro ocupa o lugar da dica.
  const apoio = erro ?? dica

  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <div className={senha ? `${estilos.caixa} ${estilos.comBotao}` : estilos.caixa}>
        <input
          {...resto}
          id={id}
          type={senha && visivel ? 'text' : type}
          aria-invalid={Boolean(erro)}
          aria-describedby={apoio && `${id}-apoio`}
        />
        {senha && (
          <button
            type="button"
            className={estilos.mostrar}
            aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}
            onClick={() => setVisivel(!visivel)}
          >
            {visivel ? 'Ocultar' : 'Mostrar'}
          </button>
        )}
      </div>
      {apoio && (
        <p id={`${id}-apoio`} className={erro ? estilos.erro : estilos.dica}>
          {apoio}
        </p>
      )}
    </div>
  )
}
