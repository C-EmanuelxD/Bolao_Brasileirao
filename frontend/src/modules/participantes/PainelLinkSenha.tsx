import { Confirmacao } from '../../shared/components/Confirmacao'
import { LinkGerado } from '../../shared/components/LinkGerado'
import { Painel, Pessoa } from '../../shared/components/Painel'
import { dia, hora } from '../../shared/datas'
import type { Usuario } from '../../shared/types/acesso'
import { useGerarLinkSenha } from './consultas'

interface Props {
  pessoa: Usuario
  aoFechar: () => void
}

export function PainelLinkSenha({ pessoa, aoFechar }: Props) {
  const gerar = useGerarLinkSenha()

  if (gerar.isSuccess) {
    const { link, expira_em } = gerar.data
    return (
      <Painel titulo="Link de nova senha" aoFechar={aoFechar}>
        <Pessoa nome={pessoa.nome} email={pessoa.email} />
        <p>
          Mande só para esta pessoa. Vale até {dia(expira_em)}, às {hora(expira_em)}.
        </p>
        <LinkGerado
          link={link}
          mensagem="Crie sua nova senha do Bolão do Brasileirão:"
          aoFechar={aoFechar}
        />
      </Painel>
    )
  }
  return (
    <Confirmacao
      titulo="Gerar link de nova senha?"
      botao="Gerar link"
      acao={gerar}
      aoConfirmar={() => gerar.mutate(pessoa.id)}
      aoFechar={aoFechar}
    >
      <Pessoa nome={pessoa.nome} email={pessoa.email} />
      <p>
        Para quem esqueceu a senha. O link vale 24 horas e cancela o anterior. A senha atual só muda
        quando a pessoa criar outra.
      </p>
    </Confirmacao>
  )
}
