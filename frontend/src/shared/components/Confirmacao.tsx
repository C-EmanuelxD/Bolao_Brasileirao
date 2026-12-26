import type { UseMutationResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from './Aviso'
import { Botao } from './Botao'
import { BotoesDoPainel, Painel } from './Painel'

interface Props {
  titulo: string
  botao: string
  /** Para ações que tiram algo de alguém ou não têm volta. */
  perigo?: boolean
  acao: Pick<UseMutationResult, 'isPending' | 'isError' | 'error'>
  aoConfirmar: () => void
  aoFechar: () => void
  /** Botão a mais, entre o principal e o Voltar. */
  outraAcao?: ReactNode
  children: ReactNode
}

export function Confirmacao({
  titulo,
  botao,
  perigo,
  acao,
  aoConfirmar,
  aoFechar,
  outraAcao,
  children,
}: Props) {
  return (
    <Painel titulo={titulo} aoFechar={aoFechar} ocupado={acao.isPending}>
      {children}
      {acao.isError && <Aviso tipo="erro">{lerErro(acao.error).mensagem}</Aviso>}
      <BotoesDoPainel>
        <Botao
          variante={perigo ? 'perigo' : 'principal'}
          ocupado={acao.isPending && 'Enviando…'}
          onClick={aoConfirmar}
        >
          {botao}
        </Botao>
        {outraAcao}
        <Botao variante="contorno" onClick={() => !acao.isPending && aoFechar()}>
          Voltar
        </Botao>
      </BotoesDoPainel>
    </Painel>
  )
}
