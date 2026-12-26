import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { apiPublica, lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { LayoutAcesso, Nota } from './LayoutAcesso'
import { useSessao } from './sessao'
import { DICA_SENHA, focarPrimeiroErro, validarSenhaNova } from './validacao'

/** Aberta pelo link /redefinir-senha#token, do e-mail ou do administrador. */
export function RedefinirSenha() {
  const token = useLocation().hash.slice(1)
  // A chave recomeça a tela se outro link for aberto na mesma aba.
  return <Formulario key={token} token={token} />
}

function Formulario({ token }: { token: string }) {
  useTitulo('Criar uma nova senha')
  const { esquecer } = useSessao()
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string>()

  const redefinir = useMutation({
    mutationFn: () => apiPublica.post('/auth/senha/redefinir', { token, senha_nova: senha }),
    // O servidor encerra a conta em todos os aparelhos, inclusive neste.
    onSuccess: esquecer,
  })

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (redefinir.isPending) return
    const novo = validarSenhaNova(senha)
    setErro(novo)
    if (novo) focarPrimeiroErro(evento)
    else redefinir.mutate()
  }

  const falha = redefinir.isError ? lerErro(redefinir.error) : null
  // 400: link vencido ou usado. 422 no token: link copiado pela metade.
  const linkInvalido = !token || falha?.status === 400 || falha?.campos.includes('token')

  if (redefinir.isSuccess) {
    return (
      <LayoutAcesso titulo="Senha alterada" texto="Use a nova senha para entrar.">
        <Aviso tipo="sucesso">
          Pronto. Por segurança, sua conta foi desconectada dos outros aparelhos.
        </Aviso>
        <div style={{ marginTop: 24 }}>
          <LinkBotao to="/entrar">Entrar</LinkBotao>
        </div>
      </LayoutAcesso>
    )
  }
  if (linkInvalido) {
    return (
      <LayoutAcesso titulo="Este link não vale mais">
        <Aviso tipo="alerta">O link está incompleto, venceu ou já foi usado.</Aviso>
        <div style={{ marginTop: 24 }}>
          <LinkBotao to="/esqueci-senha">Pedir outro link</LinkBotao>
        </div>
        <Nota>Se preferir, peça um link novo a quem organiza o bolão.</Nota>
      </LayoutAcesso>
    )
  }
  return (
    <LayoutAcesso titulo="Criar uma nova senha">
      <form noValidate onSubmit={enviar}>
        <Campo
          rotulo="Nova senha"
          type="password"
          autoComplete="new-password"
          value={senha}
          dica={DICA_SENHA}
          erro={erro}
          onChange={(e) => setSenha(e.target.value)}
        />
        {falha && <Aviso tipo="erro">{falha.mensagem}</Aviso>}
        <Botao type="submit" ocupado={redefinir.isPending && 'Salvando…'}>
          Salvar nova senha
        </Botao>
      </form>
    </LayoutAcesso>
  )
}
