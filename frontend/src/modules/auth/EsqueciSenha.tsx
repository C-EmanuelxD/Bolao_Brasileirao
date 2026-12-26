import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { apiPublica, lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { LayoutAcesso } from './LayoutAcesso'
import { focarPrimeiroErro, validarEmail } from './validacao'

export function EsqueciSenha() {
  useTitulo('Esqueci a senha')
  const [email, setEmail] = useState('')
  const [erro, setErro] = useState<string>()

  const pedir = useMutation({
    mutationFn: () =>
      apiPublica.post<{ mensagem: string }>('/auth/senha/esqueci', { email: email.trim() }),
  })

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (pedir.isPending) return
    const novo = validarEmail(email)
    setErro(novo)
    if (novo) focarPrimeiroErro(evento)
    else pedir.mutate()
  }

  return (
    <LayoutAcesso
      titulo="Esqueceu a senha?"
      texto="Enviamos um link para você criar uma nova."
    >
      <form noValidate onSubmit={enviar}>
        <Campo
          rotulo="E-mail da sua conta"
          type="email"
          autoComplete="username"
          value={email}
          erro={erro}
          onChange={(e) => setEmail(e.target.value)}
        />
        {pedir.isError && <Aviso tipo="erro">{lerErro(pedir.error).mensagem}</Aviso>}
        {pedir.isSuccess && (
          <Aviso tipo="sucesso">{pedir.data.data.mensagem} Confira também o spam.</Aviso>
        )}
        <Botao type="submit" ocupado={pedir.isPending && 'Enviando…'}>
          Enviar link
        </Botao>
      </form>
      <div style={{ marginTop: 12 }}>
        <LinkBotao variante="texto" to="/entrar">
          Voltar para entrar
        </LinkBotao>
      </div>
    </LayoutAcesso>
  )
}
