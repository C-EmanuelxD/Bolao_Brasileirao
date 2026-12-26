import { useState, type FormEvent, type ReactNode } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Campo } from '../../shared/components/Campo'
import type { Usuario } from '../../shared/types/acesso'
import {
  errosDoServidor,
  focarPrimeiroErro,
  temErro,
  validarEmail,
  validarNome,
  type Erros,
} from '../auth/validacao'
import type { useMudarParticipante } from './consultas'
import type { MudancasDoParticipante } from './tipos'

interface Props {
  pessoa: Usuario
  /** A pessoa está mudando os próprios dados. */
  propria?: boolean
  salvar: ReturnType<typeof useMudarParticipante>
  aoSalvar: (pessoa: Usuario) => void
  aoNadaMudar: () => void
  /** O que vem depois dos campos, com o botão de enviar. */
  children: ReactNode
}

export function FormularioDados({
  pessoa,
  propria = false,
  salvar,
  aoSalvar,
  aoNadaMudar,
  children,
}: Props) {
  const [nome, setNome] = useState(pessoa.nome)
  const [email, setEmail] = useState(pessoa.email)
  const [erros, setErros] = useState<Erros>({})

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (salvar.isPending) return
    const novos: Erros = { nome: validarNome(nome), email: validarEmail(email) }
    setErros(novos)
    if (temErro(novos)) {
      focarPrimeiroErro(evento)
      return
    }
    const mudancas: MudancasDoParticipante = {}
    if (nome.trim() !== pessoa.nome) mudancas.nome = nome.trim()
    if (email.trim().toLowerCase() !== pessoa.email) mudancas.email = email.trim()
    if (Object.keys(mudancas).length === 0) {
      salvar.reset()
      aoNadaMudar()
      return
    }
    salvar.mutate(
      { id: pessoa.id, mudancas },
      {
        onSuccess: aoSalvar,
        onError: (erro) => setErros(errosDoServidor(lerErro(erro).campos)),
      },
    )
  }

  return (
    <form noValidate onSubmit={enviar}>
      <Campo
        rotulo="Nome"
        maxLength={80}
        autoComplete={propria ? 'name' : 'off'}
        value={nome}
        dica={
          pessoa.participa === false
            ? undefined
            : `É assim que ${propria ? 'você' : 'a pessoa'} aparece no ranking.`
        }
        erro={erros.nome}
        onChange={(e) => setNome(e.target.value)}
      />
      <Campo
        rotulo="E-mail"
        type="email"
        autoComplete={propria ? 'email' : 'off'}
        value={email}
        dica={`É com ele que ${propria ? 'você' : 'a pessoa'} entra no bolão.`}
        erro={erros.email}
        onChange={(e) => setEmail(e.target.value)}
      />
      {salvar.isError && <Aviso tipo="erro">{lerErro(salvar.error).mensagem}</Aviso>}
      {children}
    </form>
  )
}
