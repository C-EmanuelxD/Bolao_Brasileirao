import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Carregamento } from '../../shared/components/Carregamento'
import { Recado, type DadosDoRecado } from '../../shared/components/Recado'
import { Selecao } from '../../shared/components/Selecao'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { ULTIMA_RODADA } from '../../shared/rodada'
import { useJogo, useJogosDaRodada, useRodadaAtual } from '../jogos/consultas'
import estilos from './CorrigirPlacar.module.css'
import { FormularioDoPlacar } from './FormularioDoPlacar'

const TITULO = 'Corrigir placar'
const RODADAS = Array.from({ length: ULTIMA_RODADA }, (_, i) => i + 1)

/** O endereço guarda a rodada e o jogo, para o painel e a tela do jogo abrirem direto. */
export function CorrigirPlacar() {
  useTitulo(TITULO)
  const [parametros, setParametros] = useSearchParams()
  const [recado, setRecado] = useState<DadosDoRecado | null>(null)
  const jogoId = parametros.get('jogo') ?? ''
  const consulta = useJogo(jogoId, jogoId !== '')
  const atual = useRodadaAtual()
  const rodada =
    Number(parametros.get('rodada')) || consulta.data?.rodada || atual.data?.rodada || 0
  const jogos = useJogosDaRodada(rodada, rodada > 0)

  function escolher(novos: Record<string, string>) {
    setRecado(null)
    setParametros(novos, { replace: true })
  }

  return (
    <>
      <Topo
        tom="administracao"
        titulo={TITULO}
        voltarPara="/admin"
        texto="Confira o efeito no ranking antes de confirmar."
      />
      <Conteudo>
        {rodada === 0 && !consulta.isPending && !atual.isPending ? (
          <Carregamento consulta={atual} texto="Carregando os jogos…" />
        ) : (
          <>
            <div className={estilos.escolha}>
              <Selecao
                rotulo="Rodada"
                value={rodada || ''}
                onChange={(evento) => escolher({ rodada: evento.target.value })}
              >
                {rodada === 0 && <option value="">Carregando…</option>}
                {RODADAS.map((numero) => (
                  <option key={numero} value={numero}>
                    {numero}
                  </option>
                ))}
              </Selecao>
              <Selecao
                rotulo="Jogo"
                value={jogos.data?.some(({ id }) => String(id) === jogoId) ? jogoId : ''}
                onChange={({ target }) => {
                  const base = { rodada: String(rodada) }
                  escolher(target.value ? { ...base, jogo: target.value } : base)
                }}
              >
                <option value="">{jogos.isPending ? 'Carregando…' : 'Escolha o jogo'}</option>
                {jogos.data?.map(({ id, mandante, visitante }) => (
                  <option key={id} value={id}>
                    {mandante.nome} x {visitante.nome}
                  </option>
                ))}
              </Selecao>
            </div>
            {jogos.isError && <Carregamento consulta={jogos} texto="" />}
          </>
        )}
        {jogoId !== '' &&
          (consulta.data ? (
            <FormularioDoPlacar key={jogoId} jogo={consulta.data} avisar={setRecado} />
          ) : (
            <Carregamento consulta={consulta} texto="Carregando o jogo…" />
          ))}
      </Conteudo>
      <Recado recado={recado} />
    </>
  )
}
