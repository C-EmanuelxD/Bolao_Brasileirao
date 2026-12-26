import { Botao } from '../../shared/components/Botao'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { Pessoa } from '../../shared/components/Painel'
import { quando } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import { useMudarPagamento } from './consultas'
import estilos from './PainelPagamento.module.css'
import type { AcaoDePagamento, Pagamento } from './tipos'

const RECADOS: Record<AcaoDePagamento, string> = {
  confirmar: 'Pagamento confirmado',
  recusar: 'Aviso recusado',
  desfazer: 'Pagamento pendente',
}

interface Props {
  pessoa: { id: number; nome: string; email: string }
  pagamento: Pagamento
  /** O valor da inscrição de hoje. */
  valor: number | null
  aoFechar: () => void
  aoSalvar: (recado: string, acao: AcaoDePagamento) => void
}

/** Confirma, com ou sem aviso, ou desfaz o pagamento de quem já está pago. */
export function PainelPagamento({ pessoa, pagamento, valor, aoFechar, aoSalvar }: Props) {
  const mudar = useMudarPagamento()
  const { situacao, avisou_em, valor_centavos } = pagamento
  const pago = situacao === 'pago'
  const avisou = situacao === 'aguardando'
  const quantia = pago ? valor_centavos : valor

  function enviar(acao: AcaoDePagamento) {
    if (mudar.isPending) return
    mudar.mutate(
      { id: pessoa.id, acao },
      { onSuccess: () => aoSalvar(`${RECADOS[acao]}: ${pessoa.nome}`, acao) },
    )
  }

  let texto = 'Esta pessoa ainda não avisou que pagou. Confirme só se já recebeu.'
  if (avisou) {
    texto = `Avisou que pagou${avisou_em ? ` ${quando(avisou_em)}` : ''}. Confira o valor no seu banco antes de confirmar.`
  } else if (pago) {
    texto = 'O prêmio diminui, e a pessoa só volta a concorrer quando pagar.'
  }

  return (
    <Confirmacao
      titulo={pago ? 'Desfazer o pagamento?' : 'Confirmar pagamento?'}
      botao={pago ? 'Voltar para pendente' : 'Confirmar pagamento'}
      perigo={pago}
      acao={mudar}
      aoConfirmar={() => enviar(pago ? 'desfazer' : 'confirmar')}
      aoFechar={aoFechar}
      outraAcao={
        avisou && (
          <Botao variante="contorno" onClick={() => enviar('recusar')}>
            Não recebi
          </Botao>
        )
      }
    >
      <Pessoa nome={pessoa.nome} email={pessoa.email} />
      {quantia !== null && (
        <div className={estilos.valor}>
          <span>Inscrição</span>
          <strong>{dinheiro(quantia)}</strong>
        </div>
      )}
      <p>{texto}</p>
    </Confirmacao>
  )
}
