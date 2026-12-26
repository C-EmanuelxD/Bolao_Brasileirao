// Todos os horários do bolão são de Brasília, seja qual for o fuso do aparelho.
const FUSO = 'America/Sao_Paulo'
const UM_DIA = 24 * 60 * 60 * 1000

const formatoHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  hour: '2-digit',
  minute: '2-digit',
})
const formatoDia = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  day: '2-digit',
  month: '2-digit',
})
const formatoSemana = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long' })
// O formato sueco é ano-mês-dia, que serve para comparar e ordenar.
const formatoChave = new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO })

export function hora(data: string): string {
  return formatoHora.format(new Date(data))
}

export function dia(data: string): string {
  return formatoDia.format(new Date(data))
}

export function chaveDoDia(data: string | Date): string {
  return formatoChave.format(new Date(data))
}

/** "Hoje", "Amanhã" ou "Sábado, 30/01". */
export function nomeDoDia(data: string): string {
  const agora = Date.now()
  const chave = chaveDoDia(data)
  if (chave === chaveDoDia(new Date(agora))) return 'Hoje'
  if (chave === chaveDoDia(new Date(agora + UM_DIA))) return 'Amanhã'
  const semana = formatoSemana.format(new Date(data)).replace('-feira', '')
  return `${semana[0].toUpperCase()}${semana.slice(1)}, ${dia(data)}`
}

/** "às 17:12", se for hoje, ou "em 26/12, às 17:12". */
export function quando(data: string): string {
  const hoje = chaveDoDia(data) === chaveDoDia(new Date())
  return hoje ? `às ${hora(data)}` : `em ${dia(data)}, às ${hora(data)}`
}
