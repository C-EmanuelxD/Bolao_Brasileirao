import { useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import type { Jogo } from '../jogos/tipos'
import { usePalpitesDoJogo } from '../palpites/consultas'
import { contar, numero } from '../ranking/textos'
import { usePrevia } from './consultas'
import estilos from './EfeitoNoRanking.module.css'
import type { DadosDaCorrecao } from './tipos'

const PRIMEIROS = 5

/** Quem faz a conta é o servidor, sem gravar nada. */
export function EfeitoNoRanking({ jogo, dados }: { jogo: Jogo; dados: DadosDaCorrecao | null }) {
  const previa = usePrevia(jogo.id, dados)
  const palpites = usePalpitesDoJogo(jogo.id).data
  const telaLarga = useTelaLarga()
  const [todos, setTodos] = useState(false)
  // Antes de o jogo começar, o palpite de cada um continua oculto, também aqui.
  const comPalpite = telaLarga && palpites?.revelado === true
  const porPessoa = new Map(palpites?.palpites.map((p) => [p.pessoa.id, p]))

  return (
    <section>
      <h2>Como fica o ranking</h2>
      {dados === null && (
        <p className={estilos.nota}>O efeito aparece quando você mudar algo no jogo.</p>
      )}
      {dados !== null && previa.isError && (
        <Aviso tipo="erro">{lerErro(previa.error).mensagem}</Aviso>
      )}
      {dados !== null && previa.isPending && <p role="status">Calculando…</p>}
      {dados !== null && previa.data && !previa.isError && (
        <>
          <p className={estilos.nota} role="status">
            {previa.data.mudam === 0
              ? 'Ninguém muda de pontuação.'
              : `${contar(previa.data.mudam, 'pessoa muda', 'pessoas mudam')} de pontuação.`}
          </p>
          <table className={estilos.tabela} aria-busy={previa.isPlaceholderData}>
            <thead>
              <tr>
                <th scope="col">Pos.</th>
                <th scope="col">Nome</th>
                {comPalpite && <th scope="col">Palpite</th>}
                <th scope="col">Mudança</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {previa.data.linhas
                .slice(0, telaLarga || todos ? undefined : PRIMEIROS)
                .map(({ pessoa, posicao, posicao_atual, total, total_atual }) => {
                  const palpite = porPessoa.get(pessoa.id)
                  return (
                    <tr key={pessoa.id}>
                      <td className={estilos.posicao}>{posicao}º</td>
                      <th scope="row">
                        {pessoa.nome}
                        <Movimento sobe={posicao_atual - posicao} />
                      </th>
                      {comPalpite && (
                        <td>
                          {palpite
                            ? `${palpite.gols_mandante} x ${palpite.gols_visitante}`
                            : 'Não fez'}
                        </td>
                      )}
                      <td>
                        <Mudanca pontos={total - total_atual} />
                      </td>
                      <td className={estilos.total}>{numero(total)}</td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
          {!telaLarga && !todos && previa.data.linhas.length > PRIMEIROS && (
            <Botao variante="texto" onClick={() => setTodos(true)}>
              Ver todos ({previa.data.linhas.length})
            </Botao>
          )}
        </>
      )}
    </section>
  )
}

function Movimento({ sobe }: { sobe: number }) {
  if (sobe === 0) return null
  return (
    <span className={estilos.movimento}>
      , {sobe > 0 ? 'sobe' : 'cai'} {Math.abs(sobe)}
    </span>
  )
}

function Mudanca({ pontos }: { pontos: number }) {
  if (pontos === 0) return <span className="so-leitor">Não muda</span>
  return (
    <strong>
      {pontos > 0 ? '+' : '−'}
      {Math.abs(pontos)}
    </strong>
  )
}
