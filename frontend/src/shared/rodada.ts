export const ULTIMA_RODADA = 38

/** Lê a rodada do endereço. Um valor inválido vale como "nenhuma". */
export function lerRodada(valor: string | null): number | null {
  const numero = Number(valor)
  return Number.isInteger(numero) && numero >= 1 && numero <= ULTIMA_RODADA ? numero : null
}
