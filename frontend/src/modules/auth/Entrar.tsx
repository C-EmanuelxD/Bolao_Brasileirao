import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { apiPublica, lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { useTitulo } from '../../shared/hooks/useTitulo'
import type { Acesso } from '../../shared/types/acesso'
import { LayoutAcesso, Nota } from './LayoutAcesso'
import { useSessao } from './sessao'
import { focarPrimeiroErro, temErro, validarEmail, type Erros } from './validacao'

export function Entrar() {
  useTitulo('Entrar')
  const { iniciar } = useSessao()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erros, setErros] = useState<Erros>({})

  // Depois de iniciar a sessão, a rota leva a pessoa para a tela que ela queria abrir.
  const entrar = useMutation({
    mutationFn: () => apiPublica.post<Acesso>('/auth/login', { email: email.trim(), senha }),
    onSuccess: ({ data }) => iniciar(data),
  })

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (entrar.isPending) return
    const novos: Erros = {
      email: validarEmail(email),
      senha: senha ? undefined : 'Digite sua senha.',
    }
    setErros(novos)
    if (temErro(novos)) focarPrimeiroErro(evento)
    else entrar.mutate()
  }

  return (
    <LayoutAcesso titulo="Bolão do Brasileirão" texto="Entre para palpitar e ver o ranking.">
      <form noValidate onSubmit={enviar}>
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="username"
          value={email}
          erro={erros.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          erro={erros.senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        {entrar.isError && <Aviso tipo="erro">{lerErro(entrar.error).mensagem}</Aviso>}
        <Botao type="submit" ocupado={entrar.isPending && 'Entrando…'}>
          Entrar
        </Botao>
      </form>
      <div style={{ marginTop: 12 }}>
        <LinkBotao variante="texto" to="/esqueci-senha">
          Esqueci a senha
        </LinkBotao>
      </div>
      <Nota>Ainda não participa? Peça o link de convite a quem organiza o bolão.</Nota>
    </LayoutAcesso>
  )
}
