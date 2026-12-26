const formato = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** "R$ 1.650,00". O servidor manda todos os valores em centavos. */
export function dinheiro(centavos: number): string {
  return formato.format(centavos / 100)
}
