import { dinheiro } from '../../shared/dinheiro'
import type { Clube } from '../jogos/tipos'
import type { Pessoa } from '../palpites/tipos'
import { contar } from '../ranking/textos'
import type { ItemDaConferencia, LinhaFinal, Resultado } from './tipos'

const lista = new Intl.ListFormat('pt-BR')
const MAXIMO_DE_NOMES = 6

/** "Duda", "Duda e Bia" ou, com muita gente, "Duda, Bia, … e mais 12 pessoas". */
export function juntarNomes(pessoas: Pessoa[]): string {
  const nomes = pessoas.map(({ nome }) => nome)
  if (nomes.length <= MAXIMO_DE_NOMES) return lista.format(nomes)
  const mostrados = nomes.slice(0, MAXIMO_DE_NOMES - 1)
  return lista.format([...mostrados, `mais ${nomes.length - mostrados.length} pessoas`])
}

/** "Duda venceu" ou "Duda e Bia venceram". */
export function quemVenceu({ podio }: Resultado): string {
  const vencedores = podio.filter(({ posicao }) => posicao === 1).map(({ pessoa }) => pessoa)
  if (vencedores.length === 0) return 'Resultado final'
  return `${juntarNomes(vencedores)} ${vencedores.length === 1 ? 'venceu' : 'venceram'}`
}

/** "Palmeiras foi campeão: 50 pontos para Duda e Bia." */
export function sobreOCampeao(
  { nome }: Clube,
  acertaram: Pessoa[],
  bonus: number | null | undefined,
): string {
  if (bonus === null) return `${nome} foi campeão brasileiro.`
  if (acertaram.length === 0) return `${nome} foi campeão, e ninguém acertou.`
  const pontos = bonus === undefined ? 'bônus' : contar(bonus, 'ponto', 'pontos')
  return `${nome} foi campeão: ${pontos} para ${juntarNomes(acertaram)}.`
}

/** Pódio e, se quem não pagou foi pulado, quem recebeu o prêmio no lugar. */
export function podioEPremiados(linhas: LinhaFinal[]): LinhaFinal[] {
  return linhas.filter(({ posicao, premio_centavos }) => posicao <= 3 || premio_centavos !== null)
}

interface Explicacao {
  titulo: string
  texto: string
  atalho?: { para: string; nome: string }
}

const PAGAMENTOS = { para: '/admin/participantes', nome: 'Ver pagamentos' }

/** O que cada item da conferência quer dizer, e onde se resolve. */
export function explicarItem(item: ItemDaConferencia): Explicacao {
  const { tipo, total, pessoas, mensagem, valor_centavos } = item
  const jogos = contar(total, 'jogo', 'jogos')
  const um = total === 1
  switch (tipo) {
    case 'jogos_nao_importados':
      return {
        titulo: `${um ? 'Falta' : 'Faltam'} ${jogos} no bolão`,
        texto: 'Eles chegam pela fonte dos resultados.',
      }
    case 'jogos_repetidos':
      return {
        titulo: `Há ${jogos} a mais`,
        texto: 'Marque os repetidos como cancelados.',
        atalho: { para: '/admin/placar', nome: 'Corrigir placar' },
      }
    case 'jogos_pendentes':
      return {
        titulo: `${jogos} ${um ? 'não terminou' : 'não terminaram'}`,
        texto: 'Todos precisam estar encerrados ou cancelados.',
      }
    case 'cancelamento_a_confirmar':
      return {
        titulo: um ? '1 cancelamento a confirmar' : `${total} cancelamentos a confirmar`,
        texto: 'A fonte dos resultados diz que sim. A decisão é sua.',
      }
    case 'encerrado_sem_placar':
      return {
        titulo: `${jogos} ${um ? 'encerrado' : 'encerrados'} sem placar`,
        texto: 'Informe o placar para os pontos contarem.',
      }
    case 'aviso_de_pagamento':
      return {
        titulo:
          pessoas.length === 1
            ? `${pessoas[0].nome} avisou que pagou`
            : `${total} pessoas avisaram que pagaram`,
        texto: `${pessoas.length === 1 ? '' : `${juntarNomes(pessoas)}. `}Confirme ou recuse antes de publicar.`,
        atalho: PAGAMENTOS,
      }
    case 'campeao_indefinido':
      return {
        titulo: 'Falta o campeão brasileiro',
        texto: 'A tabela do Brasileirão está incompleta. Escolha quem ganhou.',
      }
    case 'inscricoes_pendentes':
      return {
        titulo: um ? '1 pagamento pendente' : `${total} pagamentos pendentes`,
        texto: `${juntarNomes(pessoas)} ${um ? 'fica' : 'ficam'} fora dos prêmios.`,
        atalho: PAGAMENTOS,
      }
    case 'placar_divergente':
      return {
        titulo: `${jogos} com placar diferente da fonte`,
        texto: 'Vale o que você corrigiu.',
      }
    case 'jogo_recente':
      return {
        titulo: `${jogos} nas últimas 24 horas`,
        texto: 'A fonte dos resultados ainda pode corrigir o placar.',
      }
    case 'premio_sem_dono':
      return {
        titulo: `${valor_centavos ? dinheiro(valor_centavos) : 'Um prêmio'} sem dono`,
        texto: 'Não há pagantes para todos os prêmios. Resolva por fora do site.',
      }
    default:
      return { titulo: mensagem, texto: '' }
  }
}
