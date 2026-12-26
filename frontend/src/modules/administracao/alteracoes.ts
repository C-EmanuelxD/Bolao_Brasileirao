import { dinheiro } from '../../shared/dinheiro'
import { ZONAS, type ZonaComNome } from '../jogos/zonas'
import type { EstadoJogo } from '../jogos/tipos'
import { descreverJogo } from './correcao'
import type { Registro } from './tipos'

/** Opções do filtro, com os nomes que o servidor usa. */
export const ACOES: Record<string, string> = {
  resultado_corrigido: 'Jogos corrigidos',
  correcao_desfeita: 'Correções desfeitas',
  regras_alteradas: 'Regras',
  pagamento_confirmado: 'Pagamentos confirmados',
  pagamento_desfeito: 'Pagamentos desfeitos',
  aviso_recusado: 'Avisos de pagamento recusados',
  participante_editado: 'Participantes',
  zona_corrigida: 'Zonas da classificação',
  resultado_homologado: 'Resultado final publicado',
  resultado_reaberto: 'Resultado final reaberto',
}

/** O servidor guarda só códigos. Os nomes vêm das listas do bolão. */
export interface Nomes {
  pessoa: (id: number) => string
  clube: (id: number) => string
  jogo: (id: number) => string
}

export interface Mudanca {
  /** Vazio quando o título já diz o que mudou. */
  nome: string
  antes: string | null
  depois: string | null
}

export interface Descricao {
  titulo: string
  mudancas: Mudanca[]
}

type Dados = Record<string, unknown>

export function descrever(registro: Registro, nomes: Nomes): Descricao {
  const { acao, item_id: item } = registro
  const antes = registro.antes ?? {}
  const depois = registro.depois ?? {}
  const pessoa = () => (item === null ? 'participante' : nomes.pessoa(item))
  const jogo = () => (item === null ? 'jogo' : nomes.jogo(item))

  switch (acao) {
    case 'resultado_corrigido': {
      const [a, b] = [descreverResumo(antes), descreverResumo(depois)]
      return { titulo: jogo(), mudancas: [{ nome: '', antes: a, depois: b }] }
    }
    case 'correcao_desfeita':
      return {
        titulo: `Correção desfeita: ${jogo()}`,
        mudancas: [{ nome: '', antes: descreverResumo(antes), depois: 'Segue a fonte' }],
      }
    case 'pagamento_confirmado':
    case 'pagamento_desfeito':
    case 'aviso_recusado':
      return {
        titulo: `Pagamento de ${pessoa()}`,
        mudancas: [
          { nome: '', antes: descreverPagamento(antes), depois: descreverPagamento(depois) },
        ],
      }
    case 'participante_editado':
      return { titulo: `Cadastro de ${pessoa()}`, mudancas: comparar(antes, depois, CADASTRO) }
    case 'zona_corrigida':
      return {
        titulo: `Zona de ${item === null ? 'um clube' : nomes.clube(item)}`,
        mudancas: [{ nome: '', antes: nomeDaZona(antes.zona), depois: nomeDaZona(depois.zona) }],
      }
    case 'regras_alteradas':
      return { titulo: 'Regras do bolão', mudancas: comparar(antes, depois, REGRAS) }
    case 'resultado_homologado':
      return {
        titulo: 'Resultado final publicado',
        mudancas: [{ nome: '', antes: null, depois: descreverVencedores(depois, nomes) }],
      }
    case 'resultado_reaberto':
      return {
        titulo: 'Resultado final reaberto',
        mudancas: [{ nome: '', antes: descreverVencedores(antes, nomes), depois: null }],
      }
    default:
      // Uma ação nova do servidor aparece mesmo antes de o site conhecê-la.
      return { titulo: 'Outra alteração', mudancas: [] }
  }
}

/** "De X para Y." ou, em uma lista, "Taxa: de X para Y." */
export function escrever({ nome, antes, depois }: Mudanca): string {
  const inicio = nome && `${nome}: `
  // Ao recusar um cancelamento, o jogo fica como estava.
  if (antes !== null && antes === depois) return `${inicio}Continua ${antes}.`
  if (antes !== null && depois !== null)
    return `${inicio}${nome ? 'de' : 'De'} ${antes} para ${depois}.`
  return `${inicio}${antes ?? depois ?? 'mudou'}.`
}

type Campo = [nome: string, ler: (valor: unknown) => string]

const pontos = (valor: unknown) => (valor === null ? 'desligado' : `${String(valor)} pontos`)
const porcento = (valor: unknown) => `${String(valor)}%`
const simOuNao = (valor: unknown) => (valor ? 'sim' : 'não')

const REGRAS: Record<string, Campo> = {
  placar_exato: ['Placar exato', pontos],
  resultado: ['Só o resultado', pontos],
  bonus_campeao: ['Campeão brasileiro', pontos],
  inscricao_centavos: [
    'Inscrição',
    (valor) => (typeof valor === 'number' ? dinheiro(valor) : 'a definir'),
  ],
  premio_primeiro: ['1º lugar', porcento],
  premio_segundo: ['2º lugar', porcento],
  premio_terceiro: ['3º lugar', porcento],
  taxa: ['Taxa do administrador', porcento],
  rodada_limite_pagamento: [
    'Prazo de pagamento',
    (valor) => (valor === null ? 'sem limite' : `rodada ${String(valor)}`),
  ],
}

const CADASTRO: Record<string, Campo> = {
  perfil: ['Perfil', (valor) => (valor === 'admin' ? 'administrador' : 'participante')],
  ativo: ['Acesso ativo', simOuNao],
  participa: ['Participa do bolão', simOuNao],
  // São dados pessoais: o servidor só diz que mudaram.
  nome: ['Nome', String],
  email: ['E-mail', String],
}

function comparar(antes: Dados, depois: Dados, campos: Record<string, Campo>): Mudanca[] {
  return Object.keys(depois).map((chave) => {
    const [nome, ler] = campos[chave] ?? [chave.replaceAll('_', ' '), String]
    return { nome, antes: chave in antes ? ler(antes[chave]) : null, depois: ler(depois[chave]) }
  })
}

function descreverResumo(dados: Dados): string {
  const gols = (valor: unknown) => (typeof valor === 'number' ? valor : null)
  return descreverJogo({
    estado: dados.estado as EstadoJogo,
    gols_mandante: gols(dados.gols_mandante),
    gols_visitante: gols(dados.gols_visitante),
    inicio: typeof dados.inicio === 'string' ? dados.inicio : null,
  })
}

const PAGAMENTO: Record<string, string> = {
  pendente: 'Pendente',
  aguardando: 'Pendente, com aviso de pagamento',
  nao_encontrado: 'Pendente, aviso recusado',
  pago: 'Pago',
}

function descreverPagamento({ situacao, valor_centavos: valor }: Dados): string {
  const nome = PAGAMENTO[String(situacao)] ?? String(situacao)
  return typeof valor === 'number' ? `${nome}, ${dinheiro(valor)}` : nome
}

function nomeDaZona(zona: unknown): string {
  if (zona === null || zona === undefined) return 'a que vem com a tabela'
  return zona === 'nenhuma' ? 'nenhuma' : (ZONAS[zona as ZonaComNome]?.nome ?? String(zona))
}

function descreverVencedores({ vencedores }: Dados, nomes: Nomes): string {
  const lista = Array.isArray(vencedores) ? (vencedores as number[]).map(nomes.pessoa) : []
  if (lista.length === 0) return 'Sem vencedor'
  return `${lista.length > 1 ? 'Vencedores' : 'Vencedor'}: ${lista.join(', ')}`
}
