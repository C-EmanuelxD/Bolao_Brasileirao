import { useId } from 'react'
import estilos from './ConfigurarRegras.module.css'

interface Props {
  nome: string
  nota?: string
  /** Nome do campo para leitor de tela, quando o visível já é o da caixa de marcar. */
  rotulo?: string
  valor: string
  erro?: string
  aoEscrever: (valor: string) => void
  unidade?: string
  /** Aceita vírgula e ponto. Sem isso, só números inteiros. */
  decimal?: boolean
  travado: boolean
  /** Com estes dois, a regra pode ser desligada. */
  ligada?: boolean
  aoLigar?: (ligada: boolean) => void
}

/** Uma linha: nome, campo e unidade. Com as regras travadas, só mostra o valor. */
export function CampoDaRegra({
  nome,
  nota,
  rotulo,
  valor,
  erro,
  aoEscrever,
  unidade = 'pontos',
  decimal = false,
  travado,
  ligada = true,
  aoLigar,
}: Props) {
  const id = useId()
  const textos = (
    <span>
      <strong>{nome}</strong>
      {nota && <small id={`${id}-nota`}>{nota}</small>}
    </span>
  )
  if (travado) {
    let texto = 'Desligado'
    if (ligada)
      texto = valor === '' ? 'A definir' : `${valor}${unidade === '%' ? '%' : ` ${unidade}`}`
    return (
      <div className={estilos.linha}>
        {textos}
        <b>{texto}</b>
      </div>
    )
  }
  return (
    <div className={estilos.linha}>
      {aoLigar ? (
        <label className={estilos.marcar}>
          <input
            type="checkbox"
            checked={ligada}
            onChange={(evento) => aoLigar(evento.target.checked)}
          />
          {textos}
        </label>
      ) : (
        <label htmlFor={id}>{textos}</label>
      )}
      {ligada ? (
        <>
          <input
            id={id}
            className={estilos.numero}
            aria-label={rotulo ?? nome}
            aria-invalid={Boolean(erro)}
            aria-describedby={
              [nota && `${id}-nota`, erro && `${id}-erro`].filter(Boolean).join(' ') || undefined
            }
            inputMode={decimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            maxLength={decimal ? 10 : 4}
            value={valor}
            onChange={(evento) =>
              aoEscrever(evento.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''))
            }
          />
          <span className={estilos.unidade}>{unidade}</span>
        </>
      ) : (
        <span className={estilos.desligado}>Desligado</span>
      )}
      {ligada && erro && (
        <p id={`${id}-erro`} className={estilos.erro}>
          {erro}
        </p>
      )}
    </div>
  )
}
