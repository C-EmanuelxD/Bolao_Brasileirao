import { useSyncExternalStore } from 'react'

// O mesmo limite usado nos arquivos CSS.
const consulta = window.matchMedia('(min-width: 900px)')

function assinar(avisar: () => void): () => void {
  consulta.addEventListener('change', avisar)
  return () => consulta.removeEventListener('change', avisar)
}

export function useTelaLarga(): boolean {
  return useSyncExternalStore(assinar, () => consulta.matches)
}
