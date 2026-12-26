export interface Usuario {
  id: number
  nome: string
  email: string
  perfil: 'admin' | 'participante'
  ativo: boolean
  /** Falso para o administrador que só organiza. Ausente nas versões antigas da API. */
  participa?: boolean
  criado_em: string
}

export interface Acesso {
  token_acesso: string
  tipo: string
  expira_em_segundos: number
  usuario: Usuario
}
