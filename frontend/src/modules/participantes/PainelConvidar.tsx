import { useState, type FormEvent } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { LinkGerado } from '../../shared/components/LinkGerado'
import { BotoesDoPainel, Painel } from '../../shared/components/Painel'
import { Selecao } from '../../shared/components/Selecao'
import { dia, hora } from '../../shared/datas'
import { focarPrimeiroErro, validarEmail } from '../auth/validacao'
import { useCriarConvite } from './consultas'
import type { ConviteCriado } from './tipos'

const MAXIMO_DE_PESSOAS = 50
const VALIDADES = [1, 7, 15, 30]

function validarQuantidade(valor: string): string | undefined {
  const numero = Number(valor)
  const vale = /^\d+$/.test(valor.trim()) && numero >= 1 && numero <= MAXIMO_DE_PESSOAS
  return vale ? undefined : `Use um número de 1 a ${MAXIMO_DE_PESSOAS}.`
}

export function PainelConvidar({ aoFechar }: { aoFechar: () => void }) {
  const [email, setEmail] = useState('')
  const [pessoas, setPessoas] = useState('10')
  const [validade, setValidade] = useState('7')
  const [erros, setErros] = useState<{ email?: string; pessoas?: string }>({})
  const criar = useCriarConvite()
  const individual = email.trim() !== ''

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (criar.isPending) return
    const novos = individual
      ? { email: validarEmail(email) }
      : { pessoas: validarQuantidade(pessoas) }
    setErros(novos)
    if (Object.values(novos).some(Boolean)) {
      focarPrimeiroErro(evento)
      return
    }
    criar.mutate(
      {
        email: individual ? email.trim() : null,
        limite_usos: individual ? 1 : Number(pessoas),
        validade_dias: Number(validade),
      },
      {
        onError: (erro) => {
          if (lerErro(erro).campos.includes('email')) setErros({ email: 'Confira o e-mail.' })
        },
      },
    )
  }

  if (criar.isSuccess) return <ConvitePronto convite={criar.data} aoFechar={aoFechar} />
  return (
    <Painel titulo="Convidar" aoFechar={aoFechar} ocupado={criar.isPending}>
      <form noValidate onSubmit={enviar}>
        <Campo
          rotulo="E-mail (opcional)"
          type="email"
          autoComplete="off"
          value={email}
          dica="Preencha para convidar uma pessoa só. Deixe vazio para um link do grupo."
          erro={erros.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {!individual && (
          <Campo
            rotulo="Quantas pessoas podem usar o link"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            value={pessoas}
            erro={erros.pessoas}
            onChange={(e) => setPessoas(e.target.value)}
          />
        )}
        <Selecao rotulo="Validade" value={validade} onChange={(e) => setValidade(e.target.value)}>
          {VALIDADES.map((dias) => (
            <option key={dias} value={dias}>
              {dias === 1 ? '1 dia' : `${dias} dias`}
            </option>
          ))}
        </Selecao>
        {criar.isError && <Aviso tipo="erro">{lerErro(criar.error).mensagem}</Aviso>}
        <BotoesDoPainel>
          <Botao type="submit" ocupado={criar.isPending && 'Criando…'}>
            Criar link de convite
          </Botao>
          <Botao variante="contorno" onClick={() => !criar.isPending && aoFechar()}>
            Cancelar
          </Botao>
        </BotoesDoPainel>
      </form>
    </Painel>
  )
}

function ConvitePronto({ convite, aoFechar }: { convite: ConviteCriado; aoFechar: () => void }) {
  const { email, email_enviado, limite_usos, expira_em, link } = convite
  const prazo = `até ${dia(expira_em)}, às ${hora(expira_em)}`
  let texto = `Quem tiver este link pode entrar, até completar ${limite_usos} pessoas. Vale ${prazo}.`
  if (limite_usos === 1) texto = `Só a primeira pessoa que usar o link entra. Vale ${prazo}.`
  if (email) texto = `Só funciona com ${email}. Vale ${prazo}.`

  return (
    <Painel titulo="Convite criado" aoFechar={aoFechar}>
      <p style={{ overflowWrap: 'anywhere' }}>{texto}</p>
      {email && (
        <p style={{ fontWeight: 700 }}>
          {email_enviado
            ? 'O convite também foi enviado por e-mail.'
            : 'O e-mail não foi enviado. Mande o link você.'}
        </p>
      )}
      <LinkGerado
        link={link}
        mensagem="Entre no Bolão do Brasileirão 2027:"
        aoFechar={aoFechar}
      />
    </Painel>
  )
}
