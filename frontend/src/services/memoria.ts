import type { QueryClient, QueryKey } from '@tanstack/react-query'
import type { Usuario } from '../shared/types/acesso'

// Os últimos dados que chegaram ficam no aparelho, para consultar sem internet (RF43).
// Uma chave por consulta: assim, um gol não regrava tudo.
const DADOS = 'bolao:dados:'
const USUARIO = 'bolao:usuario'
// Uma versão nova do site pode esperar outro formato. O que a anterior guardou é descartado.
const VERSAO = import.meta.env.VITE_VERSAO as string

interface Guardado {
  versao: string
  chave: QueryKey
  dados: unknown
  /** Quando chegou do servidor. */
  em: number
}

const CONSULTAS = ['jogos', 'palpites', 'ranking', 'regras', 'premios', 'inscricao', 'resultado']
// Só servem com conexão, ou são do administrador.
const FORA = ['pendencias', 'todos', 'previa', 'sincronizacao']

/** Dados de outras pessoas, como e-mails e pagamentos, nunca ficam no aparelho. */
export const seGuarda = (chave: QueryKey) =>
  CONSULTAS.includes(String(chave[0])) && !FORA.includes(String(chave[1]))

// O navegador pode proibir o armazenamento. Nesse caso, o site só funciona com internet.
function tentar<T>(acao: () => T, reserva: T): T {
  try {
    return acao()
  } catch {
    return reserva
  }
}

const chavesGuardadas = () =>
  tentar(() => Object.keys(localStorage).filter((chave) => chave.startsWith(DADOS)), [])

function ler(chave: string): Guardado | null {
  return tentar(() => JSON.parse(localStorage.getItem(chave) ?? 'null') as Guardado | null, null)
}

const apagar = (chave: string) => tentar(() => localStorage.removeItem(chave), undefined)

export function guardarDados(hash: string, chave: QueryKey, dados: unknown, em: number): void {
  const texto = JSON.stringify({ versao: VERSAO, chave, dados, em } satisfies Guardado)
  const gravar = () => {
    localStorage.setItem(DADOS + hash, texto)
    return true
  }
  if (tentar(gravar, false)) return
  // Sem espaço: a metade mais antiga dá lugar.
  const antigos = chavesGuardadas()
    .map((nome) => ({ nome, em: ler(nome)?.em ?? 0 }))
    .sort((a, b) => a.em - b.em)
  antigos.slice(0, Math.ceil(antigos.length / 2)).forEach(({ nome }) => apagar(nome))
  tentar(gravar, false)
}

/** Devolve às telas o que elas ainda não têm. Nunca troca um dado que chegou depois. */
export function devolverDados(consultas: QueryClient): void {
  for (const nome of chavesGuardadas()) {
    const item = ler(nome)
    if (!item || item.versao !== VERSAO) apagar(nome)
    else if (consultas.getQueryData(item.chave) === undefined) {
      consultas.setQueryData(item.chave, item.dados, { updatedAt: item.em })
    }
  }
}

export function lerUsuario(): Usuario | null {
  return tentar(() => JSON.parse(localStorage.getItem(USUARIO) ?? 'null') as Usuario | null, null)
}

export function guardarUsuario(usuario: Usuario): void {
  // Os dados de uma pessoa não podem aparecer para a próxima.
  if (lerUsuario()?.id !== usuario.id) esquecerTudo()
  tentar(() => localStorage.setItem(USUARIO, JSON.stringify(usuario)), undefined)
}

export function esquecerTudo(): void {
  chavesGuardadas().forEach(apagar)
  apagar(USUARIO)
}
