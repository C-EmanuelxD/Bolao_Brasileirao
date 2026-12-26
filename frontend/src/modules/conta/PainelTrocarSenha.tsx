import { useState, type FormEvent } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { BotoesDoPainel, Painel } from '../../shared/components/Painel'
import {
  DICA_SENHA,
  errosDoServidor,
  focarErro,
  focarPrimeiroErro,
  validarSenhaNova,
} from '../auth/validacao'
import { useTrocarSenha } from './consultas'

interface Props {
  email: string
  aoTrocar: () => void
  aoFechar: () => void
}

export function PainelTrocarSenha({ email, aoTrocar, aoFechar }: Props) {
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [erros, setErros] = useState<{ atual?: string; nova?: string }>({})
  const trocar = useTrocarSenha()

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (trocar.isPending) return
    const novos = {
      atual: atual ? undefined : 'Digite sua senha atual.',
      nova: validarSenhaNova(nova),
    }
    setErros(novos)
    if (novos.atual || novos.nova) {
      trocar.reset()
      focarPrimeiroErro(evento)
      return
    }
    const formulario = evento.currentTarget
    trocar.mutate(
      { senha_atual: atual, senha_nova: nova },
      {
        onSuccess: aoTrocar,
        onError: (erro) => {
          const { status, mensagem, campos } = lerErro(erro)
          const atualErrada = status === 400 || campos.includes('senha_atual')
          setErros({
            atual: atualErrada ? (status === 400 ? mensagem : 'Confira a senha atual.') : undefined,
            nova: errosDoServidor(campos).senha,
          })
          focarErro(formulario)
        },
      },
    )
  }

  const noCampo = Boolean(erros.atual || erros.nova)
  return (
    <Painel titulo="Trocar senha" aoFechar={aoFechar} ocupado={trocar.isPending}>
      <form noValidate onSubmit={enviar}>
        {/* Diz ao gerenciador de senhas de qual conta é a senha. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <Campo
          rotulo="Senha atual"
          type="password"
          autoComplete="current-password"
          value={atual}
          erro={erros.atual}
          onChange={(e) => setAtual(e.target.value)}
        />
        <Campo
          rotulo="Nova senha"
          type="password"
          autoComplete="new-password"
          value={nova}
          dica={DICA_SENHA}
          erro={erros.nova}
          onChange={(e) => setNova(e.target.value)}
        />
        <p>Sua conta será desconectada dos outros aparelhos.</p>
        {trocar.isError && !noCampo && (
          <Aviso tipo="erro">{lerErro(trocar.error).mensagem}</Aviso>
        )}
        <BotoesDoPainel>
          <Botao type="submit" ocupado={trocar.isPending && 'Salvando…'}>
            Salvar nova senha
          </Botao>
          <Botao variante="contorno" onClick={() => !trocar.isPending && aoFechar()}>
            Cancelar
          </Botao>
        </BotoesDoPainel>
      </form>
    </Painel>
  )
}
