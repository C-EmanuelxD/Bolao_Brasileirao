import estilos from './Recado.module.css'

export interface DadosDoRecado {
  texto: string
  desfazer?: () => void
}

/** Faixa no pé da tela com o resultado da última ação. Fica até a próxima. */
export function Recado({ recado }: { recado: DadosDoRecado | null }) {
  return (
    <div className={estilos.regiao} role="status">
      {recado && (
        <div className={estilos.recado}>
          <span>{recado.texto}</span>
          {recado.desfazer && (
            <button type="button" onClick={recado.desfazer}>
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
  )
}
