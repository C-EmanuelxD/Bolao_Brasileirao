import { Link } from 'react-router-dom'
import { dia, hora } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import { usePremios } from './consultas'
import estilos from './ResumoPagamentos.module.css'
import type { Pagamentos } from './tipos'

/** Só conta o que o administrador já confirmou. Aviso de pagamento não entra. */
export function ResumoPagamentos({ dados }: { dados: Pagamentos }) {
  const { pagos, pendentes, inscricao_centavos: valor, total_pendente_centavos: falta } = dados
  const total = pagos + pendentes
  const premios = usePremios().data

  return (
    <div className={estilos.resumo}>
      <p className={estilos.quantos}>
        {pagos} de {total} pagos
      </p>
      <div className={estilos.barra} aria-hidden="true">
        <div style={{ width: `${total > 0 ? (pagos / total) * 100 : 0}%` }} />
      </div>
      <p>
        {dinheiro(dados.total_pago_centavos)} recebidos.
        {falta ? ` Faltam ${dinheiro(falta)}.` : ''}
      </p>
      {valor === null && (
        <p className={estilos.alerta}>
          Valor da inscrição a definir. Sem ele, não dá para confirmar pagamentos.{' '}
          <Link to="/admin/regras">Definir o valor</Link>
        </p>
      )}
      {valor !== null && dados.pagamento_ate && <p>{descreverPrazo(dados.pagamento_ate)}</p>}
      {premios && premios.arrecadado_centavos > 0 && (
        <dl className={estilos.premios}>
          {premios.premios.map(({ lugar, percentual, valor_centavos }) => (
            <div key={lugar}>
              <dt>
                Prêmio do {lugar}º<span>, {percentual}%</span>
              </dt>
              <dd>{dinheiro(valor_centavos)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

function descreverPrazo(limite: string): string {
  return Date.parse(limite) <= Date.now()
    ? `O prazo para pagar terminou em ${dia(limite)}. Só dá para confirmar quem avisou antes.`
    : `Prazo para pagar: ${dia(limite)}, às ${hora(limite)}.`
}
