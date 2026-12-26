import { useSyncExternalStore } from 'react'

// O navegador só sabe se há rede. Quem diz se o servidor responde são os próprios pedidos.
let semConexao = typeof navigator !== 'undefined' && !navigator.onLine
const ouvintes = new Set<() => void>()

export function marcarSemConexao(valor: boolean): void {
  if (valor === semConexao) return
  semConexao = valor
  ouvintes.forEach((ouvinte) => ouvinte())
}

export function assinarConexao(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

export const estaSemConexao = () => semConexao
export const useSemConexao = () => useSyncExternalStore(assinarConexao, estaSemConexao)

window.addEventListener('offline', () => marcarSemConexao(true))
