import type { UseQueryResult } from '@tanstack/react-query'
import { usePagamentos } from '../pagamentos/consultas'
import { useParticipantes } from '../participantes/consultas'
import { usePendencias } from './consultas'
import { descreverJogo } from './correcao'
import type { Pendencia } from './tipos'

interface Item {
  chave: string
  titulo: string
  texto: string
  botao: string
  para: string
}

interface Esperando {
  /** Só existe quando tudo chegou: sem os pagamentos, "nada esperando" poderia ser falso. */
  itens?: Item[]
  resumo: string
  /** A primeira consulta que ainda falta, para mostrar a espera ou o erro. */
  falta?: UseQueryResult
}

/** O que precisa de uma decisão do administrador. */
export function useEsperando(): Esperando {
  const pendencias = usePendencias()
  const pagamentos = usePagamentos()
  const participantes = useParticipantes()
  if (!pendencias.data || !pagamentos.data || !participantes.data) {
    const falta = [pendencias, pagamentos, participantes].find(({ data }) => !data)
    return { resumo: '', falta }
  }

  const itens = pendencias.data.map(descreverPendencia)
  const nomes = new Map(participantes.data.map(({ id, nome }) => [id, nome]))
  const avisaram = pagamentos.data.pessoas
    .filter(({ situacao }) => situacao === 'aguardando')
    .map(({ usuario_id: id }) => nomes.get(id) ?? `Participante ${id}`)
  if (avisaram.length > 0) {
    itens.push({
      chave: 'pagamentos',
      titulo:
        avisaram.length === 1
          ? `${avisaram[0]} avisou que pagou`
          : `${avisaram.length} pessoas avisaram que pagaram`,
      texto:
        avisaram.length === 1
          ? 'Confira no seu banco e confirme o pagamento.'
          : `${avisaram.join(', ')}. Confira no seu banco e confirme os pagamentos.`,
      botao: 'Ver pagamentos',
      para: '/admin/participantes',
    })
  }
  if (pagamentos.data.inscricao_centavos === null) {
    itens.push({
      chave: 'inscricao',
      titulo: 'Falta o valor da inscrição',
      texto: 'Sem ele, ninguém consegue avisar que pagou, e você não confirma pagamentos.',
      botao: 'Definir o valor',
      para: '/admin/regras',
    })
  }

  let resumo = 'Nada esperando você agora.'
  if (itens.length === 1) resumo = '1 item precisa de uma decisão.'
  if (itens.length > 1) resumo = `${itens.length} itens precisam de uma decisão.`
  return { itens, resumo }
}

function descreverPendencia({ motivo, jogo, fonte }: Pendencia): Item {
  const nome = `${jogo.mandante.nome} x ${jogo.visitante.nome}`
  const comum = { chave: `jogo-${jogo.id}`, para: `/admin/placar?jogo=${jogo.id}` }
  if (motivo === 'cancelamento_a_confirmar') {
    return {
      ...comum,
      titulo: `${nome}: foi cancelado?`,
      texto: 'A fonte dos resultados diz que sim. Nada muda no bolão até você confirmar.',
      botao: 'Decidir',
    }
  }
  return {
    ...comum,
    titulo: `${nome}: dados diferentes`,
    texto: `No bolão, com a sua correção: ${descreverJogo(jogo)}. Na fonte dos resultados: ${descreverJogo(fonte)}.`,
    botao: 'Conferir placar',
  }
}
