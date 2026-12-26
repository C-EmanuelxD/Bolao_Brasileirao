import { Botao } from '../../shared/components/Botao'
import { BotoesDoPainel, Painel } from '../../shared/components/Painel'
import type { Usuario } from '../../shared/types/acesso'
import { useMudarParticipante } from './consultas'
import { FormularioDados } from './FormularioDados'

interface Props {
  pessoa: Usuario
  aoSalvar: (pessoa: Usuario) => void
  aoFechar: () => void
}

export function PainelEditar({ pessoa, aoSalvar, aoFechar }: Props) {
  const salvar = useMudarParticipante()
  return (
    <Painel titulo="Editar participante" aoFechar={aoFechar} ocupado={salvar.isPending}>
      <FormularioDados pessoa={pessoa} salvar={salvar} aoSalvar={aoSalvar} aoNadaMudar={aoFechar}>
        <BotoesDoPainel>
          <Botao type="submit" ocupado={salvar.isPending && 'Salvando…'}>
            Salvar
          </Botao>
          <Botao variante="contorno" onClick={() => !salvar.isPending && aoFechar()}>
            Cancelar
          </Botao>
        </BotoesDoPainel>
      </FormularioDados>
    </Painel>
  )
}
