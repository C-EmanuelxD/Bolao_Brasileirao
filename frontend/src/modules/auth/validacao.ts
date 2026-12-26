import type { FormEvent } from 'react'

const TAMANHO_MINIMO = 8
const TAMANHO_MAXIMO = 128

export type Erros = Partial<Record<'nome' | 'email' | 'senha', string>>

export const DICA_SENHA = `Pelo menos ${TAMANHO_MINIMO} caracteres.`

const MENSAGENS: Record<string, string> = {
  nome: 'Escreva de 2 a 80 caracteres.',
  email: 'Confira o e-mail. Exemplo: nome@email.com',
  senha: `Use de ${TAMANHO_MINIMO} a ${TAMANHO_MAXIMO} caracteres.`,
}

export function validarNome(nome: string): string | undefined {
  const tamanho = [...nome.trim()].length
  return tamanho < 2 || tamanho > 80 ? MENSAGENS.nome : undefined
}

export function validarEmail(email: string): string | undefined {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? undefined : MENSAGENS.email
}

export function validarSenhaNova(senha: string): string | undefined {
  const tamanho = [...senha].length
  return tamanho < TAMANHO_MINIMO || tamanho > TAMANHO_MAXIMO ? MENSAGENS.senha : undefined
}

export function temErro(erros: Erros): boolean {
  return Object.values(erros).some(Boolean)
}

/** Converte os campos recusados pelo servidor nas mensagens da tela. */
export function errosDoServidor(campos: string[]): Erros {
  return Object.fromEntries(
    campos
      .map((campo) => (campo === 'senha_nova' ? 'senha' : campo))
      .filter((campo) => campo in MENSAGENS)
      .map((campo) => [campo, MENSAGENS[campo]]),
  )
}

/** Leva o foco ao primeiro campo com erro, depois que a tela mostrar as mensagens. */
export function focarPrimeiroErro(evento: FormEvent<HTMLFormElement>): void {
  focarErro(evento.currentTarget)
}

export function focarErro(formulario: HTMLFormElement): void {
  requestAnimationFrame(() => {
    formulario.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus()
  })
}
