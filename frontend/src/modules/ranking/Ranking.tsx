import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import abas from '../../shared/components/Abas.module.css'
import { Carregamento } from '../../shared/components/Carregamento'
import { SeletorDeRodada } from '../../shared/components/SeletorDeRodada'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { lerRodada } from '../../shared/rodada'
import { useSessao } from '../auth/sessao'
import { useRodadaAtual } from '../jogos/consultas'
import { usePessoaNoRanking, useRanking } from './consultas'
import { PontosDaPessoa } from './PontosDaPessoa'
import estilos from './Ranking.module.css'
import { ID_DA_MINHA_LINHA, TabelaRanking } from './TabelaRanking'
import { comecou, contar, explicar, numero, temPosicoes } from './textos'
import type { PessoaNoRanking, Ranking as DadosDoRanking, Visao } from './tipos'

const VISOES: Visao[] = ['agora', 'definitivo', 'rodada']

const jaComecou = ({ rodadas }: PessoaNoRanking) =>
  rodadas.some(({ andamento }) => comecou(andamento))

/** No computador, os pontos da pessoa ficam ao lado do ranking. No celular, em outra tela. */
export function Ranking() {
  const { id } = useParams()
  const telaLarga = useTelaLarga()
  const pessoaId = id === undefined ? null : Number(id)
  if (pessoaId !== null && !(Number.isSafeInteger(pessoaId) && pessoaId > 0)) {
    return <Navigate to="/ranking" replace />
  }
  if (pessoaId !== null && !telaLarga) return <TelaDaPessoa id={pessoaId} />
  return <TelaDoRanking escolhida={pessoaId} />
}

function TelaDoRanking({ escolhida }: { escolhida: number | null }) {
  useTitulo('Ranking')
  const [parametros, setParametros] = useSearchParams()
  const telaLarga = useTelaLarga()
  const eu = useSessao().usuario?.id
  const pedida = VISOES.find((visao) => visao === parametros.get('visao')) ?? 'agora'
  const rodadaAtual = useRodadaAtual()
  const rodada = lerRodada(parametros.get('rodada')) ?? rodadaAtual.data?.rodada ?? null

  const consulta = useRanking(pedida, rodada)
  const dados = consulta.data
  const publicado = Boolean(dados?.homologado_em)
  // Com o resultado publicado, as duas visões gerais são a mesma.
  const visao = publicado && pedida === 'definitivo' ? 'agora' : pedida

  const mudar = (chave: 'visao' | 'rodada', valor: string) =>
    setParametros(
      (atuais) => {
        atuais.set(chave, valor)
        if (valor === 'agora') atuais.delete('visao')
        return atuais
      },
      { replace: true },
    )

  const opcoes: [Visao, string][] = [
    ['agora', publicado ? 'Final' : 'Agora'],
    ...(publicado ? [] : ([['definitivo', 'Definitivo']] as [Visao, string][])),
    ['rodada', rodada ? `Rodada ${rodada}` : 'Rodada'],
  ]
  const linhas = dados?.linhas ?? []
  // Quem só organiza não está na lista: começa pela primeira pessoa.
  const doLado = escolhida ?? linhas.find(({ pessoa }) => pessoa.id === eu)?.pessoa.id
  const pessoaDoLado = doLado ?? linhas[0]?.pessoa.id

  return (
    <>
      <Topo
        titulo="Ranking"
        acao={
          visao === 'rodada' &&
          rodada && (
            <SeletorDeRodada rodada={rodada} aoMudar={(nova) => mudar('rodada', String(nova))} />
          )
        }
        texto={
          dados &&
          `${numero(dados.andamento.concluidos)} de ${contar(dados.andamento.total, 'jogo concluído', 'jogos concluídos')}`
        }
      >
        <div
          className={`${abas.abas} ${publicado ? '' : abas.tres}`}
          role="group"
          aria-label="O que somar"
        >
          {opcoes.map(([opcao, nome]) => (
            <button
              key={opcao}
              type="button"
              aria-pressed={opcao === visao}
              onClick={() => mudar('visao', opcao)}
            >
              {nome}
            </button>
          ))}
        </div>
      </Topo>
      <Conteudo>
        <div className={estilos.colunas}>
          <div>
            {dados ? (
              <Lista
                dados={dados}
                visao={visao}
                eu={eu}
                aberta={telaLarga ? pessoaDoLado : undefined}
              />
            ) : (
              <Carregamento
                consulta={visao === 'rodada' && !rodada ? rodadaAtual : consulta}
                texto="Carregando o ranking…"
              />
            )}
          </div>
          {telaLarga && pessoaDoLado !== undefined && (
            <PessoaDoLado
              key={pessoaDoLado}
              id={pessoaDoLado}
              nome={linhas.find(({ pessoa }) => pessoa.id === pessoaDoLado)?.pessoa.nome}
              escolhida={escolhida !== null}
              publicado={publicado}
              semSeletor={visao === 'rodada'}
            />
          )}
        </div>
      </Conteudo>
    </>
  )
}

interface PropsLista {
  dados: DadosDoRanking
  visao: Visao
  eu: number | undefined
  aberta: number | undefined
}

function Lista({ dados, visao, eu, aberta }: PropsLista) {
  const comPosicoes = temPosicoes(dados, visao)
  const indice = dados.linhas.findIndex(({ pessoa }) => pessoa.id === eu)

  function irParaMinhaLinha() {
    const link = document.getElementById(ID_DA_MINHA_LINHA)
    link?.focus({ preventScroll: true })
    link?.scrollIntoView({ block: 'center' })
  }

  if (dados.linhas.length === 0) {
    return <p className={estilos.nota}>Ninguém entrou no bolão ainda.</p>
  }
  return (
    <>
      <p className={estilos.nota}>{explicar(dados, visao)}</p>
      {/* Em lista curta, a linha já está à vista. */}
      {comPosicoes && indice >= 7 && (
        <button type="button" className={estilos.minhaPosicao} onClick={irParaMinhaLinha}>
          Ver minha posição: {dados.linhas[indice].posicao}º
        </button>
      )}
      <TabelaRanking
        dados={dados}
        visao={visao}
        comPosicoes={comPosicoes}
        eu={eu}
        aberta={aberta}
      />
      <Rodape dados={dados} visao={visao} />
    </>
  )
}

function Rodape({ dados, visao }: { dados: DadosDoRanking; visao: Visao }) {
  const { andamento, maximo_a_somar, bonus_a_disputar, homologado_em } = dados
  const naRodada = visao === 'rodada'
  const faltam = andamento.por_comecar
  const partes = []
  if (faltam > 0 && maximo_a_somar > 0) {
    partes.push(
      `${faltam === 1 ? 'Falta' : 'Faltam'} começar ${contar(faltam, 'jogo', 'jogos')}: cada pessoa ainda pode somar até ${contar(maximo_a_somar, 'ponto', 'pontos')}${bonus_a_disputar > 0 ? `, mais ${bonus_a_disputar} do campeão` : ''}.`,
    )
  }
  partes.push(
    naRodada
      ? 'No empate, vale quem tem mais placares exatos e depois mais resultados certos.'
      : 'No empate, vale quem tem mais placares exatos, depois mais resultados certos e, por fim, quem acertou o campeão.',
  )
  return (
    <div className={estilos.rodape}>
      <p>Escolha um nome para ver os pontos por rodada.</p>
      <p>{homologado_em && !naRodada ? partes.at(-1) : partes.join(' ')}</p>
    </div>
  )
}

interface PropsDoLado {
  id: number
  nome: string | undefined
  /** Escolhida na tabela, e não a que aparece sozinha. */
  escolhida: boolean
  publicado: boolean
  semSeletor: boolean
}

function PessoaDoLado({ id, nome, escolhida, publicado, semSeletor }: PropsDoLado) {
  const consulta = usePessoaNoRanking(id)
  const eu = useSessao().usuario?.id
  const { data } = consulta
  const titulo = data?.geral.pessoa.nome ?? nome ?? 'Pontos'
  return (
    <section className={estilos.lateral} aria-labelledby="pessoa-do-lado">
      {/* Ao escolher um nome, o foco vem para cá (App.tsx). */}
      <h2
        id="pessoa-do-lado"
        className={estilos.nome}
        tabIndex={-1}
        data-foco={escolhida || undefined}
      >
        {id === eu ? `${titulo}, você` : titulo}
      </h2>
      {data ? (
        <>
          <p className={estilos.discreto}>
            {contar(data.geral.total, 'ponto', 'pontos')}
            {jaComecou(data) && `, ${data.geral.posicao}º lugar${publicado ? '' : ' por enquanto'}`}
            {`. ${contar(data.geral.exatos, 'exato', 'exatos')}, ${contar(data.geral.certos, 'certo', 'certos')}.`}
          </p>
          <PontosDaPessoa dados={data} publicado={publicado} semSeletor={semSeletor} />
        </>
      ) : (
        <Carregamento consulta={consulta} texto="Carregando os pontos…" />
      )}
    </section>
  )
}

function TelaDaPessoa({ id }: { id: number }) {
  const consulta = usePessoaNoRanking(id)
  const ranking = useRanking('agora')
  const navegar = useNavigate()
  const [parametros] = useSearchParams()
  const eu = useSessao().usuario?.id
  const { data } = consulta
  const publicado = Boolean(ranking.data?.homologado_em)
  const pessoas = ranking.data?.linhas.map(({ pessoa }) => pessoa) ?? []
  const daTela = data && !pessoas.some((pessoa) => pessoa.id === id) ? [data.geral.pessoa] : []
  useTitulo(data ? `Pontos de ${data.geral.pessoa.nome}` : 'Pontos')

  return (
    <>
      <Topo
        titulo="Pontos"
        voltarPara="/ranking"
        acao={
          pessoas.length + daTela.length > 0 && (
            <div className={estilos.quem}>
              <span aria-hidden="true">de</span>
              <select
                aria-label="Ver pontos de"
                value={id}
                onChange={(evento) =>
                  void navegar(
                    { pathname: `/ranking/${evento.target.value}`, search: parametros.toString() },
                    // Troca só os dados da tela: o foco continua na escolha.
                    { replace: true, state: { manterFoco: true } },
                  )
                }
              >
                {[...daTela, ...pessoas].map((pessoa) => (
                  <option key={pessoa.id} value={pessoa.id}>
                    {pessoa.id === eu ? `${pessoa.nome} (você)` : pessoa.nome}
                  </option>
                ))}
              </select>
            </div>
          )
        }
      >
        {data && (
          <dl className={estilos.numeros}>
            {jaComecou(data) && (
              <div>
                <dd>{data.geral.posicao}º</dd>
                <dt>{publicado ? 'lugar' : 'por enquanto'}</dt>
              </div>
            )}
            <div>
              <dd>{numero(data.geral.total)}</dd>
              <dt>{data.geral.total === 1 ? 'ponto' : 'pontos'}</dt>
            </div>
            <div>
              <dd>{data.geral.exatos}</dd>
              <dt>{data.geral.exatos === 1 ? 'exato' : 'exatos'}</dt>
            </div>
            <div>
              <dd>{data.geral.certos}</dd>
              <dt>{data.geral.certos === 1 ? 'certo' : 'certos'}</dt>
            </div>
          </dl>
        )}
      </Topo>
      <Conteudo>
        {data ? (
          <PontosDaPessoa key={id} dados={data} publicado={publicado} />
        ) : (
          <Carregamento consulta={consulta} texto="Carregando os pontos…" />
        )}
      </Conteudo>
    </>
  )
}
