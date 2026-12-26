import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Icone } from '../../shared/components/Icone'
import { dia, hora, quando } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import { useAvisarPagamento, useInscricao } from './consultas'
import estilos from './Inscricao.module.css'
import type { Inscricao as Dados } from './tipos'

/** Situação da inscrição e o botão "Já paguei". Se a consulta falhar, o bloco não aparece. */
export function Inscricao({ soPendente = false }: { soPendente?: boolean }) {
  const { data } = useInscricao()
  if (!data?.situacao) return null
  // No Início, só aparece o que pede uma atitude.
  if (soPendente && (data.situacao === 'pago' || data.inscricao_centavos === null)) return null

  if (data.situacao === 'pago') {
    return (
      <div className={estilos.linha}>
        <span>
          <strong>Inscrição</strong>
          {data.inscricao_centavos !== null && `, ${dinheiro(data.inscricao_centavos)}`}
        </span>
        <span className={estilos.pago}>
          <Icone nome="certo" /> Pago
        </span>
      </div>
    )
  }
  if (data.inscricao_centavos === null) {
    return (
      <div className={estilos.linha}>
        <strong>Inscrição</strong>
        <span>Valor a definir</span>
      </div>
    )
  }
  return <Pendente dados={data} valor={data.inscricao_centavos} />
}

const TITULOS = {
  pendente: 'Inscrição pendente',
  aguardando: 'Aguardando confirmação',
  nao_encontrado: 'Pagamento não encontrado',
}

function Pendente({ dados, valor }: { dados: Dados; valor: number }) {
  const avisar = useAvisarPagamento()
  const situacao = dados.situacao as keyof typeof TITULOS
  const esperando = situacao === 'aguardando'

  return (
    <section
      className={esperando ? `${estilos.quadro} ${estilos.esperando}` : estilos.quadro}
      aria-label="Inscrição"
    >
      <div role="status">
        <div className={estilos.alto}>
          <span>{TITULOS[situacao]}</span>
          <span>{dinheiro(valor)}</span>
        </div>
        <p>{explicar(dados)}</p>
      </div>
      {avisar.isError && <Aviso tipo="erro">{lerErro(avisar.error).mensagem}</Aviso>}
      {(esperando || dados.pode_avisar) && (
        <Botao
          variante={esperando ? 'texto' : 'contorno'}
          ocupado={avisar.isPending && 'Enviando…'}
          onClick={() => avisar.mutate(!esperando)}
        >
          {esperando && 'Desfazer o aviso'}
          {situacao === 'pendente' && 'Já paguei'}
          {situacao === 'nao_encontrado' && 'Avisar de novo que paguei'}
        </Botao>
      )}
    </section>
  )
}

function explicar({ situacao, avisou_em, pagamento_ate, pode_avisar }: Dados): string {
  if (situacao === 'aguardando') {
    return `Você avisou que pagou${avisou_em ? ` ${quando(avisou_em)}` : ''}. O administrador vai conferir. Até lá, a inscrição continua pendente.`
  }
  if (!pode_avisar) {
    const venceu = pagamento_ate !== null && Date.parse(pagamento_ate) <= Date.now()
    return venceu
      ? `O prazo para pagar terminou em ${dia(pagamento_ate)}. Fale com o administrador.`
      : 'Não dá mais para avisar pelo site. Fale com o administrador.'
  }
  const prazo = pagamento_ate ? ` O prazo é ${dia(pagamento_ate)}, às ${hora(pagamento_ate)}.` : ''
  if (situacao === 'nao_encontrado') {
    return `O administrador não encontrou o valor. Fale com ele e avise de novo depois de resolver.${prazo}`
  }
  return `Pague direto ao administrador. Você já pode palpitar, mas só concorre aos prêmios depois de pagar.${prazo}`
}
