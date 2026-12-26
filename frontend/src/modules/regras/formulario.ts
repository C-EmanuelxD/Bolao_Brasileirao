import type { Faixa } from '../palpites/tipos'
import { FAIXAS } from './faixas'
import type { PontosPorFaixa, Regras, RegrasParaSalvar } from './tipos'

/** O que está escrito na tela, ainda como texto. */
export interface Campos {
  ligadas: Record<Faixa | 'bonus_campeao', boolean>
  textos: Record<CampoDeTexto, string>
}

export type CampoDeTexto =
  | Faixa
  | 'bonus_campeao'
  | 'inscricao'
  | 'premio_primeiro'
  | 'premio_segundo'
  | 'premio_terceiro'
  | 'taxa'

export const PREMIOS = ['premio_primeiro', 'premio_segundo', 'premio_terceiro'] as const
const NOMES_DAS_FAIXAS = FAIXAS.map(({ faixa }) => faixa)

export function camposDe(regras: Regras): Campos {
  const comPontos = [...NOMES_DAS_FAIXAS, 'bonus_campeao'] as const
  const texto = (valor: number | null) => (valor === null ? '' : String(valor))
  return {
    ligadas: Object.fromEntries(
      comPontos.map((nome) => [nome, regras[nome] !== null]),
    ) as Campos['ligadas'],
    textos: {
      ...(Object.fromEntries(
        [...comPontos, ...PREMIOS, 'taxa' as const].map((nome) => [nome, texto(regras[nome])]),
      ) as Campos['textos']),
      inscricao: escreverReais(regras.inscricao_centavos),
    },
  }
}

/** 15000 vira "150". 15050 vira "150,50". */
function escreverReais(centavos: number | null): string {
  if (centavos === null) return ''
  const resto = centavos % 100
  return `${Math.floor(centavos / 100)}${resto ? `,${String(resto).padStart(2, '0')}` : ''}`
}

/** Vazio vira null, "ainda não definida". Um valor que não dá para entender vira NaN. */
export function lerReais(texto: string): number | null {
  const limpo = texto.trim()
  if (limpo === '') return null
  // O ponto só vale como separador de milhar: "1.500" é mil e quinhentos.
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo)) return NaN
  const [reais, centavos = ''] = limpo.replaceAll('.', '').split(',')
  return Number(reais) * 100 + Number(centavos.padEnd(2, '0'))
}

const lerInteiro = (texto: string) => (/^\d+$/.test(texto) ? Number(texto) : NaN)
const entre = (valor: number, menor: number, maior: number) => valor >= menor && valor <= maior

export type Erros = Partial<Record<CampoDeTexto | 'faixas', string>>

/** As mesmas conferências do servidor, para avisar enquanto a pessoa digita. */
export function conferir({ ligadas, textos }: Campos): Erros {
  const erros: Erros = {}
  let anterior: { nome: string; pontos: number } | undefined
  for (const { faixa, nome } of FAIXAS) {
    if (!ligadas[faixa]) continue
    const pontos = lerInteiro(textos[faixa])
    if (!entre(pontos, 1, 100)) {
      erros[faixa] = 'Digite de 1 a 100 pontos.'
      continue
    }
    if (anterior && pontos > anterior.pontos) {
      erros[faixa] = `Não pode valer mais que “${anterior.nome}”, que vale ${anterior.pontos}.`
    }
    anterior = { nome, pontos }
  }
  if (!NOMES_DAS_FAIXAS.some((faixa) => ligadas[faixa])) {
    erros.faixas = 'Ligue pelo menos uma forma de pontuar.'
  }
  if (ligadas.bonus_campeao && !entre(lerInteiro(textos.bonus_campeao), 1, 1000)) {
    erros.bonus_campeao = 'Digite de 1 a 1.000 pontos.'
  }
  const inscricao = conferirInscricao(textos.inscricao)
  if (inscricao) erros.inscricao = inscricao
  for (const nome of [...PREMIOS, 'taxa' as const]) {
    if (!entre(lerInteiro(textos[nome]), 0, 100)) erros[nome] = 'Digite de 0 a 100.'
  }
  return erros
}

/** Vazio não é erro: é "ainda não definida". */
export function conferirInscricao(texto: string): string | undefined {
  const inscricao = lerReais(texto)
  if (inscricao === null || entre(inscricao, 1, 10_000_000)) return undefined
  return 'Digite um valor de até 100.000 reais, como 150 ou 150,50.'
}

export const somarPremios = ({ textos }: Campos) =>
  PREMIOS.reduce((soma, nome) => soma + (lerInteiro(textos[nome]) || 0), 0)

export function lerFaixas({ ligadas, textos }: Campos): PontosPorFaixa {
  return Object.fromEntries(
    NOMES_DAS_FAIXAS.map((faixa) => [faixa, ligadas[faixa] ? Number(textos[faixa]) : null]),
  ) as PontosPorFaixa
}

/** Só depois de conferir. O servidor recebe sempre todas as regras. */
export function lerRegras(campos: Campos): RegrasParaSalvar {
  const { ligadas, textos } = campos
  return {
    ...lerFaixas(campos),
    bonus_campeao: ligadas.bonus_campeao ? Number(textos.bonus_campeao) : null,
    inscricao_centavos: lerReais(textos.inscricao),
    premio_primeiro: Number(textos.premio_primeiro),
    premio_segundo: Number(textos.premio_segundo),
    premio_terceiro: Number(textos.premio_terceiro),
    taxa: Number(textos.taxa),
  }
}

/** Só o que o servidor recebe, para devolver as regras de antes no Desfazer. */
export const paraSalvar = (regras: Regras) => lerRegras(camposDe(regras))

/** Ao ligar uma faixa sem valor, sugere um entre as vizinhas ligadas. */
export function sugerirPontos({ ligadas, textos }: Campos, faixa: Faixa): string {
  const posicao = NOMES_DAS_FAIXAS.indexOf(faixa)
  const pontos = (nome: Faixa) =>
    ligadas[nome] ? lerInteiro(textos[nome]) || undefined : undefined
  const acima = NOMES_DAS_FAIXAS.slice(0, posicao).map(pontos).findLast(Boolean)
  const abaixo = NOMES_DAS_FAIXAS.slice(posicao + 1)
    .map(pontos)
    .find(Boolean)
  if (acima && abaixo) return String(Math.round((acima + abaixo) / 2))
  return String(abaixo ?? Math.max(1, Math.floor((acima ?? 20) / 2)))
}
