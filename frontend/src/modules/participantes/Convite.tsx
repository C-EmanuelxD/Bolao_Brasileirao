import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { apiPublica, lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { useTitulo } from '../../shared/hooks/useTitulo'
import type { Acesso } from '../../shared/types/acesso'
import { LayoutAcesso, Nota } from '../auth/LayoutAcesso'
import { useSessao } from '../auth/sessao'
import {
  DICA_SENHA,
  errosDoServidor,
  focarPrimeiroErro,
  temErro,
  validarEmail,
  validarNome,
  validarSenhaNova,
  type Erros,
} from '../auth/validacao'

interface ConsultaConvite {
  valido: boolean
  /** Preenchido quando o convite foi feito para um e-mail específico. */
  email: string | null
}

async function consultar(token: string): Promise<ConsultaConvite> {
  try {
    const { data } = await apiPublica.post<ConsultaConvite>('/convites/consultar', { token })
    return data
  } catch (erro) {
    // 422: o link foi copiado pela metade.
    if (lerErro(erro).status === 422) return { valido: false, email: null }
    throw erro
  }
}

/** Aberta pelo link /convite#token, enviado pelo administrador. */
export function Convite() {
  useTitulo('Convite')
  const token = useLocation().hash.slice(1)
  const convite = useQuery({
    queryKey: ['convite', token],
    queryFn: () => consultar(token),
    enabled: token !== '',
    // Uma nova consulta no meio do cadastro poderia trocar a tela de quem está digitando.
    staleTime: Infinity,
    retry: false,
  })

  if (convite.isError) {
    return (
      <LayoutAcesso titulo="Seu convite para o bolão">
        <Aviso tipo="erro">{lerErro(convite.error).mensagem}</Aviso>
        <div style={{ marginTop: 24 }}>
          <Botao onClick={() => void convite.refetch()} ocupado={convite.isFetching && 'Abrindo…'}>
            Tentar de novo
          </Botao>
        </div>
      </LayoutAcesso>
    )
  }
  if (token && convite.isPending) {
    return (
      <LayoutAcesso titulo="Seu convite para o bolão">
        <p role="status" style={{ marginTop: 16 }}>
          Abrindo o convite…
        </p>
      </LayoutAcesso>
    )
  }
  if (!convite.data?.valido) {
    return (
      <LayoutAcesso titulo="Este convite não vale mais">
        <Aviso tipo="alerta">O link está incompleto, venceu ou já foi usado.</Aviso>
        <Nota>Peça um convite novo a quem organiza o bolão.</Nota>
        <JaTenhoConta />
      </LayoutAcesso>
    )
  }
  return <Cadastro key={token} token={token} emailDoConvite={convite.data.email} />
}

function JaTenhoConta() {
  return (
    <div style={{ marginTop: 8 }}>
      <LinkBotao variante="texto" to="/entrar">
        Já tenho conta
      </LinkBotao>
    </div>
  )
}

/** A mensagem do servidor fala com o administrador. Aqui quem lê é quem recebeu o convite. */
function explicarRecusa(erro: unknown): string {
  const { mensagem } = lerErro(erro)
  return mensagem.startsWith('O resultado final já foi publicado')
    ? 'O bolão já terminou: o resultado final foi publicado, e não entram contas novas.'
    : mensagem
}

interface PropsCadastro {
  token: string
  emailDoConvite: string | null
}

function Cadastro({ token, emailDoConvite }: PropsCadastro) {
  const { iniciar } = useSessao()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState(emailDoConvite ?? '')
  const [senha, setSenha] = useState('')
  const [erros, setErros] = useState<Erros>({})

  const cadastrar = useMutation({
    mutationFn: () =>
      apiPublica.post<Acesso>('/auth/cadastro', {
        token,
        nome: nome.trim(),
        email: email.trim(),
        senha,
      }),
    onSuccess: ({ data }) => iniciar(data),
    onError: (erro) => setErros(errosDoServidor(lerErro(erro).campos)),
  })

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (cadastrar.isPending) return
    const novos: Erros = {
      nome: validarNome(nome),
      email: validarEmail(email),
      senha: validarSenhaNova(senha),
    }
    setErros(novos)
    if (temErro(novos)) focarPrimeiroErro(evento)
    else cadastrar.mutate()
  }

  return (
    <LayoutAcesso
      titulo="Você foi chamado para o bolão do Brasileirão"
      texto="Crie sua conta para palpitar nos 380 jogos e disputar o ranking."
    >
      <form noValidate onSubmit={enviar}>
        <Campo
          rotulo="Seu nome"
          autoComplete="name"
          maxLength={80}
          value={nome}
          dica="É assim que você aparece no ranking."
          erro={erros.nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="username"
          value={email}
          readOnly={emailDoConvite !== null}
          dica={emailDoConvite ? 'Este convite só funciona com este e-mail.' : undefined}
          erro={erros.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Crie uma senha"
          type="password"
          autoComplete="new-password"
          value={senha}
          dica={DICA_SENHA}
          erro={erros.senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        {cadastrar.isError && <Aviso tipo="erro">{explicarRecusa(cadastrar.error)}</Aviso>}
        <Botao type="submit" ocupado={cadastrar.isPending && 'Criando conta…'}>
          Criar conta e entrar
        </Botao>
      </form>
      <Nota>Usamos seu nome e e-mail só para o bolão.</Nota>
      <JaTenhoConta />
    </LayoutAcesso>
  )
}
