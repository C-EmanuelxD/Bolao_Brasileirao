import type { Usuario } from '../../shared/types/acesso'

export type MudancasDoParticipante = Partial<Pick<Usuario, 'nome' | 'email' | 'perfil' | 'ativo' | 'participa'>>

export interface Convite {
  id: number
  /** Preenchido quando o convite só serve para um e-mail. */
  email: string | null
  limite_usos: number
  usos: number
  situacao: 'valido' | 'esgotado' | 'vencido' | 'revogado'
  criado_em: string
  expira_em: string
}

export interface NovoConvite {
  email: string | null
  limite_usos: number
  validade_dias: number
}

export interface ConviteCriado extends Convite {
  link: string
  email_enviado: boolean
}

export interface LinkSenha {
  link: string
  expira_em: string
}
