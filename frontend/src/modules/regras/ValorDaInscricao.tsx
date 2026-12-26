import { useRef, useState, type FormEvent } from 'react'
import { Botao } from '../../shared/components/Botao'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { dinheiro } from '../../shared/dinheiro'
import { CampoDaRegra } from './CampoDaRegra'
import estilos from './ConfigurarRegras.module.css'
import { useSalvarRegras } from './consultas'
import { conferirInscricao, lerReais, paraSalvar } from './formulario'
import type { Regras } from './tipos'

/** Para quem esqueceu o valor até o primeiro jogo. Só dá para definir uma vez, por isso confirma. */
export function ValorDaInscricao({ regras, aoSalvar }: { regras: Regras; aoSalvar: () => void }) {
  const [texto, setTexto] = useState('')
  const [tentou, setTentou] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)
  const salvar = useSalvarRegras()
  const valor = lerReais(texto)
  const erro = conferirInscricao(texto) ?? (tentou && valor === null ? 'Digite o valor.' : undefined)

  function conferir(evento: FormEvent) {
    evento.preventDefault()
    setTentou(true)
    if (valor === null || erro) formulario.current?.querySelector('input')?.focus()
    else setConfirmando(true)
  }

  function confirmar() {
    if (salvar.isPending) return
    // Este formulário some assim que o valor chega, e o onSuccess do mutate não seria chamado.
    salvar
      .mutateAsync({ ...paraSalvar(regras), inscricao_centavos: valor })
      .then(aoSalvar)
      // A recusa aparece na confirmação.
      .catch(() => undefined)
  }

  function fechar() {
    salvar.reset()
    setConfirmando(false)
  }

  return (
    <form ref={formulario} onSubmit={conferir} noValidate className={estilos.prazo}>
      <h2>Valor da inscrição</h2>
      <p className={estilos.nota}>
        Ainda não foi definido. Dá para definir uma vez, e depois ele não muda mais.
      </p>
      <CampoDaRegra
        nome="Inscrição"
        valor={texto}
        erro={erro}
        aoEscrever={setTexto}
        unidade="reais"
        decimal
        travado={false}
      />
      <div className={estilos.salvar}>
        <Botao type="submit">Definir valor</Botao>
      </div>
      {confirmando && valor !== null && (
        <Confirmacao
          titulo={`Inscrição de ${dinheiro(valor)}?`}
          botao="Definir valor"
          acao={salvar}
          aoConfirmar={confirmar}
          aoFechar={fechar}
        >
          <p>O campeonato já começou. Depois de definido, o valor não muda mais.</p>
        </Confirmacao>
      )}
    </form>
  )
}
