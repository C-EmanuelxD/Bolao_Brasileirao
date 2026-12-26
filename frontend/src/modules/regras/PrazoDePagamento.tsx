import { useState, type FormEvent } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Selecao } from '../../shared/components/Selecao'
import { dia, hora } from '../../shared/datas'
import { ULTIMA_RODADA } from '../../shared/rodada'
import estilos from './ConfigurarRegras.module.css'
import { useMudarPrazo } from './consultas'
import type { Regras } from './tipos'

const RODADAS = Array.from({ length: ULTIMA_RODADA }, (_, i) => i + 1)

/** Não trava com as outras regras, por isso é salvo à parte. */
export function PrazoDePagamento({ regras, aoSalvar }: { regras: Regras; aoSalvar: () => void }) {
  const salvo = regras.rodada_limite_pagamento
  // Até a pessoa mexer, acompanha o que está salvo.
  const [mudada, setMudada] = useState<string | null>(null)
  const escolhida = mudada ?? (salvo === null ? '' : String(salvo))
  const mudar = useMudarPrazo()
  const rodada = escolhida === '' ? null : Number(escolhida)

  function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (mudar.isPending) return
    mudar.mutate(rodada, {
      onSuccess: () => {
        setMudada(null)
        aoSalvar()
      },
    })
  }

  return (
    <form onSubmit={enviar} className={estilos.prazo}>
      <h2>Prazo de pagamento</h2>
      <p className={estilos.nota}>
        Pode mudar a qualquer momento, mesmo depois que o campeonato começar.
      </p>
      <Selecao
        rotulo="Pagar até o início de"
        value={escolhida}
        onChange={(evento) => setMudada(evento.target.value)}
      >
        <option value="">Sem limite</option>
        {RODADAS.map((numero) => (
          <option key={numero} value={numero}>
            Rodada {numero}
          </option>
        ))}
      </Selecao>
      <p className={estilos.nota}>{descrever(regras)}</p>
      {mudar.isError && <Aviso tipo="erro">{lerErro(mudar.error).mensagem}</Aviso>}
      <div className={estilos.salvar}>
        <Botao type="submit" variante="contorno" ocupado={mudar.isPending && 'Salvando…'}>
          Salvar prazo
        </Botao>
      </div>
    </form>
  )
}

function descrever({ rodada_limite_pagamento: rodada, pagamento_ate }: Regras): string {
  if (rodada === null) return 'Hoje não há limite.'
  if (!pagamento_ate) return `Hoje vale a rodada ${rodada}, que ainda não tem data.`
  return `Hoje vale a rodada ${rodada}: ${dia(pagamento_ate)}, às ${hora(pagamento_ate)}.`
}
