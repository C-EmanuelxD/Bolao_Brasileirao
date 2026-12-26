import { useEffect, useState } from 'react'

const INTERVALO = 15_000

/** Relógio do aparelho, atualizado algumas vezes por minuto. */
export function useAgora(): number {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), INTERVALO)
    return () => clearInterval(relogio)
  }, [])
  return agora
}
