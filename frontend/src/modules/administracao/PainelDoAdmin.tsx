import type { ReactNode } from 'react'
import { LinkBotao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { LinhaDeMenu } from '../../shared/components/LinhaDeMenu'
import { horaOuDia } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { AvisoPlacaresParados } from '../jogos/AvisoPlacaresParados'
import { useAdiados, useSincronizacao } from '../jogos/consultas'
import { usePagamentos } from '../pagamentos/consultas'
import { useHistorico, useTodosOsJogos } from './consultas'
import { useEsperando } from './esperando'
import { ItemDoHistorico } from './ItemDoHistorico'
import estilos from './PainelDoAdmin.module.css'
import { useNomes } from './useNomes'

export function PainelDoAdmin() {
  useTitulo('Administração')
  const telaLarga = useTelaLarga()
  const { itens, resumo, falta } = useEsperando()

  const lista = itens ? (
    <>
      {/* No computador, o resumo já aparece no alto. */}
      {itens.length === 0 && !telaLarga && <p className={estilos.nada}>{resumo}</p>}
      {itens.map(({ chave, titulo, texto, botao, para }, i) => (
        <article key={chave} className={estilos.item}>
          <div>
            <h3>{titulo}</h3>
            <p>{texto}</p>
          </div>
          <LinkBotao to={para} variante={i === 0 ? 'principal' : 'contorno'}>
            {botao}
          </LinkBotao>
        </article>
      ))}
    </>
  ) : (
    falta && <Carregamento consulta={falta} texto="Carregando…" />
  )

  return (
    <>
      <Topo
        tom="administracao"
        titulo={telaLarga ? 'Esperando você' : 'Administração'}
        voltarPara="/mais"
        texto={telaLarga ? resumo : 'Bolão do Brasileirão 2027'}
      />
      <Conteudo>
        <AvisoPlacaresParados />
        <div className={estilos.colunas}>
          <div>
            {telaLarga ? (
              <>
                {lista}
                <UltimasAlteracoes />
              </>
            ) : (
              <>
                <h2>Esperando você</h2>
                {lista}
                <h2>Tudo do bolão</h2>
                <Menu />
              </>
            )}
          </div>
          <Situacao />
        </div>
      </Conteudo>
    </>
  )
}

/** No computador, estas telas ficam na barra do alto. */
function Menu() {
  return (
    <>
      <LinhaDeMenu
        para="/admin/participantes"
        titulo="Participantes e pagamentos"
        texto="Confirmar, convidar e dar acesso"
      />
      <LinhaDeMenu
        para="/admin/placar"
        titulo="Corrigir placar"
        texto="Placar, adiamento ou cancelamento"
      />
      <LinhaDeMenu
        para="/admin/regras"
        titulo="Regras e prêmios"
        texto="Pontos, inscrição, prêmios e prazo"
      />
      <LinhaDeMenu
        para="/admin/encerrar"
        titulo="Encerrar o bolão"
        texto="Conferir tudo e divulgar o vencedor"
      />
      <LinhaDeMenu
        para="/admin/historico"
        titulo="Histórico de alterações"
        texto="Quem mudou o quê, e quando"
      />
    </>
  )
}

function UltimasAlteracoes() {
  const { data } = useHistorico('', 3)
  const { nomes, prontos } = useNomes()
  if (!data?.length || !prontos) return null
  return (
    <section>
      <h2>Últimas alterações</h2>
      {data.slice(0, 3).map((registro) => (
        <ItemDoHistorico key={registro.id} registro={registro} nomes={nomes} />
      ))}
    </section>
  )
}

function Situacao() {
  const jogos = useTodosOsJogos().data
  const adiados = useAdiados().data
  const pagamentos = usePagamentos().data
  const busca = useSincronizacao().data
  const encerrados = jogos?.filter(({ estado }) => estado === 'encerrado').length

  let textoAdiados: string | undefined
  if (adiados) {
    const semData = adiados.filter(({ inicio }) => inicio === null).length
    textoAdiados = adiados.length === 0 ? 'Nenhum' : String(adiados.length)
    if (semData > 0)
      textoAdiados += `, ${semData === adiados.length ? '' : `${semData} com `}data a definir`
  }

  let textoBusca: string | undefined
  if (busca) {
    const ultima = busca.ultima_atualizacao
    textoBusca = ultima
      ? `${horaOuDia(ultima)}, ${busca.funcionando ? 'sem falhas' : 'com falha depois'}`
      : 'Ainda não houve'
  }

  return (
    <section>
      <h2>Situação do bolão</h2>
      <dl className={estilos.situacao}>
        <Linha nome="Jogos encerrados">{jogos && `${encerrados} de ${jogos.length}`}</Linha>
        <Linha nome="Jogos adiados">{textoAdiados}</Linha>
        <Linha nome="Participantes">{pagamentos?.pessoas.length}</Linha>
        <Linha nome="Recebido">{pagamentos && dinheiro(pagamentos.total_pago_centavos)}</Linha>
        <Linha nome="Pendente">
          {pagamentos &&
            (pagamentos.total_pendente_centavos === null
              ? 'Valor a definir'
              : dinheiro(pagamentos.total_pendente_centavos))}
        </Linha>
        <Linha nome="Última atualização">{textoBusca}</Linha>
      </dl>
    </section>
  )
}

function Linha({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div>
      <dt>{nome}</dt>
      <dd>{children ?? '…'}</dd>
    </div>
  )
}
