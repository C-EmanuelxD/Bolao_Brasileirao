import type { Palpite } from './tipos'

export type Placar = readonly [number, number]

/** Palpite que ainda não foi confirmado e, por isso, fica guardado no aparelho. */
export interface Guardado {
  jogoId: number
  rodada: number
  confronto: string
  gols: Placar
  noServidor: Palpite | null
  /** Placares enviados sem resposta: o servidor pode ter gravado um deles. */
  semResposta: Placar[]
}

// Uma chave por jogo: assim, duas abas abertas não apagam os palpites uma da outra.
const prefixo = (usuarioId: number) => `bolao:palpites:${usuarioId}:`

// O navegador pode proibir o armazenamento. Nesse caso, o palpite só fica na memória.
function tentar<T>(acao: () => T, reserva: T): T {
  try {
    return acao()
  } catch {
    return reserva
  }
}

function chaves(usuarioId: number): string[] {
  return tentar(
    () => Object.keys(localStorage).filter((chave) => chave.startsWith(prefixo(usuarioId))),
    [],
  )
}

export function guardar(usuarioId: number, item: Guardado): void {
  tentar(() => localStorage.setItem(prefixo(usuarioId) + item.jogoId, JSON.stringify(item)), null)
}

export function apagar(usuarioId: number, jogoId: number): void {
  tentar(() => localStorage.removeItem(prefixo(usuarioId) + jogoId), null)
}

export function apagarTodos(usuarioId: number): void {
  chaves(usuarioId).forEach((chave) => tentar(() => localStorage.removeItem(chave), null))
}

const ehPlacar = (valor: unknown): valor is Placar =>
  Array.isArray(valor) && valor.length === 2 && valor.every((gols) => Number.isInteger(gols))

export function lerGuardados(usuarioId: number): Guardado[] {
  return chaves(usuarioId).flatMap((chave) => {
    const item = tentar(
      () => JSON.parse(localStorage.getItem(chave) ?? 'null') as Guardado | null,
      null,
    )
    return item && Number.isInteger(item.jogoId) && ehPlacar(item.gols)
      ? [{ ...item, semResposta: (item.semResposta ?? []).filter(ehPlacar) }]
      : []
  })
}
