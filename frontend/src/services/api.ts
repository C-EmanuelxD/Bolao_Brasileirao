import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { Acesso } from '../shared/types/acesso'
import { marcarSemConexao } from './conexao'

// A hospedagem gratuita pode levar cerca de 1 minuto para acordar o servidor.
const opcoes = { baseURL: '/api', timeout: 90_000 }

/** Para rotas abertas: entrar, convite e senha. */
export const apiPublica = axios.create(opcoes)

/** Para o restante: envia o token e, se ele vencer, renova e repete o pedido. */
export const api = axios.create(opcoes)

for (const cliente of [apiPublica, api]) {
  cliente.interceptors.response.use(
    (resposta) => {
      marcarSemConexao(false)
      return resposta
    },
    (erro: unknown) => {
      if (axios.isAxiosError(erro) && !axios.isCancel(erro)) marcarSemConexao(!respondeu(erro))
      throw erro
    },
  )
}

/** Toda recusa do back-end traz "detail". Sem ele, a falha foi no caminho. */
const respondeu = ({ response }: AxiosError) =>
  response !== undefined &&
  (response.status < 500 || (response.data as { detail?: unknown })?.detail !== undefined)

// Só em memória: o localStorage pode ser lido por qualquer script da página.
let tokenAcesso: string | null = null
let renovacao: Promise<Acesso> | null = null
let avisarFimDaSessao = () => {}

export function guardarToken(token: string | null): void {
  tokenAcesso = token
}

export function aoEncerrarSessao(avisar: () => void): () => void {
  avisarFimDaSessao = avisar
  return () => {
    avisarFimDaSessao = () => {}
  }
}

/** Troca o cookie do login por um token novo. Pedidos simultâneos usam a mesma renovação. */
export function renovarAcesso(): Promise<Acesso> {
  renovacao ??= apiPublica
    .post<Acesso>('/auth/renovar')
    .then(({ data }) => {
      guardarToken(data.token_acesso)
      return data
    })
    .finally(() => {
      renovacao = null
    })
  return renovacao
}

api.interceptors.request.use((pedido) => {
  if (tokenAcesso) pedido.headers.Authorization = `Bearer ${tokenAcesso}`
  return pedido
})

api.interceptors.response.use(undefined, async (erro: unknown) => {
  if (!axios.isAxiosError(erro) || erro.response?.status !== 401) throw erro
  const pedido = erro.config as (InternalAxiosRequestConfig & { repetido?: boolean }) | undefined
  if (!pedido || pedido.repetido) throw erro

  try {
    await renovarAcesso()
  } catch (falha) {
    // Sem internet, a sessão continua: só o servidor pode dizer que ela acabou.
    if (lerErro(falha).status === 401) {
      guardarToken(null)
      avisarFimDaSessao()
    }
    throw falha
  }
  pedido.repetido = true
  return api(pedido)
})

export interface ErroApi {
  mensagem: string
  /** Ausente quando o servidor não respondeu. */
  status?: number
  /** Campos recusados pelo servidor (resposta 422). */
  campos: string[]
}

export function lerErro(erro: unknown): ErroApi {
  if (!axios.isAxiosError(erro)) {
    return { mensagem: 'Algo deu errado. Tente de novo.', campos: [] }
  }
  const status = erro.response?.status
  const detalhe: unknown = erro.response?.data?.detail

  if (typeof detalhe === 'string') return { mensagem: detalhe, status, campos: [] }
  if (Array.isArray(detalhe)) {
    const campos = detalhe.map((item: { loc?: unknown[] }) => String(item.loc?.at(-1)))
    return { mensagem: 'Confira os dados e tente de novo.', status, campos }
  }
  // Sem "detail", a resposta veio do caminho até o back-end, não dele.
  return {
    mensagem: 'Não foi possível falar com o servidor. Confira sua internet e tente de novo.',
    status,
    campos: [],
  }
}
