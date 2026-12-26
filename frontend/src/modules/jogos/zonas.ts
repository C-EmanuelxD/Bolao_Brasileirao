import type { Zona } from './tipos'

export const ZONAS: Record<Exclude<Zona, 'nenhuma'>, { nome: string; cor: string }> = {
  libertadores: { nome: 'Libertadores', cor: 'var(--anil)' },
  pre_libertadores: { nome: 'Pré-Libertadores', cor: 'var(--pre-libertadores)' },
  sul_americana: { nome: 'Sul-Americana', cor: 'var(--sucesso)' },
  rebaixamento: { nome: 'Rebaixamento', cor: 'var(--erro)' },
}

export type ZonaComNome = keyof typeof ZONAS
export const NOMES_DAS_ZONAS = Object.keys(ZONAS) as ZonaComNome[]
