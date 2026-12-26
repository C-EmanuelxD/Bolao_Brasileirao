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
const formatoMes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, month: 'long' })
// O formato sueco é ano-mês-dia, que serve para comparar e ordenar.
const formatoChave = new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO })
const formatoCampo = new Intl.DateTimeFormat('sv-SE', {
  timeZone: FUSO,
  dateStyle: 'short',
  timeStyle: 'short',
})

export function hora(data: string): string {
  return formatoHora.format(new Date(data))
}

export function dia(data: string): string {
  return formatoDia.format(new Date(data))
}

export function chaveDoDia(data: string | Date): string {
  return formatoChave.format(new Date(data))
}

/** Como um campo de data e hora espera: "2027-01-30T16:00". */
export function paraCampoDeData(data: string): string {
  return formatoCampo.format(new Date(data)).replace(' ', 'T')
}

/** "Julho" ou, em outro ano, "Julho de 2026". */
export function nomeDoMes(data: string): string {
  const mes = formatoMes.format(new Date(data))
  const ano = chaveDoDia(data).slice(0, 4)
  const texto = ano === chaveDoDia(new Date()).slice(0, 4) ? mes : `${mes} de ${ano}`
  return `${texto[0].toUpperCase()}${texto.slice(1)}`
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

/** "17:12", se for hoje, ou "26/12, às 17:12". */
export function horaOuDia(data: string): string {
  const hoje = chaveDoDia(data) === chaveDoDia(new Date())
  return hoje ? hora(data) : `${dia(data)}, às ${hora(data)}`
}

/** "às 17:12", se for hoje, ou "em 26/12, às 17:12". */
export function quando(data: string): string {
  const hoje = chaveDoDia(data) === chaveDoDia(new Date())
  return hoje ? `às ${hora(data)}` : `em ${dia(data)}, às ${hora(data)}`
}
