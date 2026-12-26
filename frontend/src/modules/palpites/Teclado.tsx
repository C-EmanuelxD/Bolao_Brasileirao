import { Botao } from '../../shared/components/Botao'
import estilos from './Teclado.module.css'

const TECLAS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

interface Props {
  clube: string
  aoDigitar: (gols: number) => void
  aoApagar: () => void
  aoFechar: () => void
}

export function Teclado({ clube, aoDigitar, aoApagar, aoFechar }: Props) {
  return (
    <div className={estilos.teclado} role="group" aria-label="Teclado de gols">
      <div className={estilos.alto}>
        <strong aria-live="polite">Gols: {clube}</strong>
        <Botao variante="texto" onClick={aoApagar}>
          Apagar
        </Botao>
        <Botao variante="texto" onClick={aoFechar}>
          Fechar
        </Botao>
      </div>
      <div className={estilos.teclas}>
        {TECLAS.map((tecla) => (
          <button key={tecla} type="button" onClick={() => aoDigitar(tecla)}>
            {tecla}
          </button>
        ))}
      </div>
    </div>
  )
}
