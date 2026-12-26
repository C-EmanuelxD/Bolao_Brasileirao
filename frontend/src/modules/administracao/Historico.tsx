import { useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Selecao } from '../../shared/components/Selecao'
import { dia, hora, nomeDoMes } from '../../shared/datas'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { useHistorico } from './consultas'
import { ACOES, descrever, type Mudanca, type Nomes } from './alteracoes'
import estilos from './Historico.module.css'
import { ItemDoHistorico } from './ItemDoHistorico'
import type { Registro } from './tipos'
import { useNomes } from './useNomes'

export function Historico() {
  const telaLarga = useTelaLarga()
  useTitulo('Histórico de alterações')
  const [acao, setAcao] = useState('')
  const historico = useHistorico(acao)
  const { nomes, prontos } = useNomes()
  const registros = prontos ? historico.data : undefined

  return (
    <>
      <Topo
        tom="administracao"
        titulo={telaLarga ? 'Histórico de alterações' : 'Histórico'}
        voltarPara="/admin"
        texto="Tudo o que administradores mudaram."
      />
      <Conteudo>
        <div className={estilos.filtro}>
          <Selecao rotulo="Mostrar" value={acao} onChange={(e) => setAcao(e.target.value)}>
            <option value="">Tudo</option>
            {Object.entries(ACOES).map(([valor, nome]) => (
              <option key={valor} value={valor}>
                {nome}
              </option>
            ))}
          </Selecao>
        </div>
        {registros ? (
          <>
            {registros.length === 0 && (
              <p className={estilos.vazio}>
                {acao ? 'Nada deste tipo até agora.' : 'Nenhuma alteração até agora.'}
              </p>
            )}
            {registros.length > 0 &&
              (telaLarga ? (
                <Tabela registros={registros} nomes={nomes} />
              ) : (
                <PorMes registros={registros} nomes={nomes} />
              ))}
            {historico.isFetchNextPageError && (
              <Aviso tipo="erro">{lerErro(historico.error).mensagem}</Aviso>
            )}
            {historico.hasNextPage && (
              <div className={estilos.mais}>
                <Botao
                  variante="contorno"
                  ocupado={historico.isFetchingNextPage && 'Buscando…'}
                  onClick={() => void historico.fetchNextPage()}
                >
                  Ver mais
                </Botao>
              </div>
            )}
          </>
        ) : (
          <Carregamento consulta={historico} texto="Carregando o histórico…" />
        )}
      </Conteudo>
    </>
  )
}

interface Props {
  registros: Registro[]
  nomes: Nomes
}

function PorMes({ registros, nomes }: Props) {
  const meses = new Map<string, Registro[]>()
  for (const registro of registros) {
    const mes = nomeDoMes(registro.momento)
    meses.set(mes, [...(meses.get(mes) ?? []), registro])
  }
  return [...meses].map(([mes, itens]) => (
    <section key={mes} className={estilos.mes}>
      <h2>{mes}</h2>
      {itens.map((registro) => (
        <ItemDoHistorico key={registro.id} registro={registro} nomes={nomes} />
      ))}
    </section>
  ))
}

function Tabela({ registros, nomes }: Props) {
  return (
    <table className={estilos.tabela}>
      <thead>
        <tr>
          <th scope="col">Quando</th>
          <th scope="col">Quem</th>
          <th scope="col">O que mudou</th>
          <th scope="col">Antes</th>
          <th scope="col">Depois</th>
          <th scope="col">Motivo</th>
        </tr>
      </thead>
      <tbody>
        {registros.map((registro) => {
          const { titulo, mudancas } = descrever(registro, nomes)
          return (
            <tr key={registro.id}>
              <td className={estilos.quando}>
                {dia(registro.momento)} às {hora(registro.momento)}
              </td>
              <td>{registro.administrador}</td>
              <th scope="row">{titulo}</th>
              <Valores mudancas={mudancas} qual="antes" />
              <Valores mudancas={mudancas} qual="depois" />
              <td>{registro.motivo}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Valores({ mudancas, qual }: { mudancas: Mudanca[]; qual: 'antes' | 'depois' }) {
  return (
    <td>
      {mudancas.map(
        ({ nome, [qual]: valor }) =>
          valor !== null && <div key={nome}>{nome ? `${nome}: ${valor}` : valor}</div>,
      )}
    </td>
  )
}
