import { Link } from 'react-router-dom'
import { Icone } from './Icone'
import estilos from './LinhaDeMenu.module.css'

export function LinhaDeMenu({ para, titulo, texto }: Record<'para' | 'titulo' | 'texto', string>) {
  return (
    <Link to={para} className={estilos.linha}>
      <span>
        <strong>{titulo}</strong>
        {texto}
      </span>
      <Icone nome="proximo" />
    </Link>
  )
}
