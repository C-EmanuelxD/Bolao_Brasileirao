import { Link, useSearchParams } from 'react-router-dom'
import { Carregamento } from '../../shared/components/Carregamento'
import { SeletorDeRodada } from '../../shared/components/SeletorDeRodada'
import { lerRodada } from '../../shared/rodada'
import { useSessao } from '../auth/sessao'
import { useRodadaAtual } from '../jogos/consultas'
import { resumo, temPlacar } from '../jogos/situacao'
import type { Jogo } from '../jogos/tipos'
import { LegendaDasPlacas, PlacaPontos } from '../palpites/PlacaPontos'
import { placar } from '../palpites/rodada'
import { useRodadaDaPessoa } from './consultas'
import { GraficoDeRodadas } from './GraficoDeRodadas'
import estilos from './Pontos.module.css'
import { comecou, contar, explicarRodada } from './textos'
import type { JogoPontuado, PessoaNoRanking, RodadaDaPessoa } from './tipos'

interface Props {
  dados: PessoaNoRanking
  publicado: boolean
  /** Ao lado do ranking da rodada, quem escolhe a rodada é o alto da tela. */
  semSeletor?: boolean
}

/** Pontos por rodada de uma pessoa e, abaixo, a rodada escolhida jogo a jogo. */
export function PontosDaPessoa({ dados, publicado, semSeletor = false }: Props) {
  const { geral, rodadas } = dados
  const [parametros, setParametros] = useSearchParams()
  const atual = useRodadaAtual()
  const escolher = (nova: number) =>
    setParametros(
      (atuais) => {
        atuais.set('rodada', String(nova))
        return atuais
      },
      { replace: true },
    )

  const pedida = lerRodada(parametros.get('rodada'))
  let rodada = pedida
  if (rodada === null && !atual.isPending) {
    const daVez = atual.data?.rodada ?? rodadas[0]?.rodada ?? 1
    // Entre duas rodadas, a última disputada diz mais que a próxima, ainda vazia.
    rodada = semSeletor ? daVez : (ultimaDisputada(rodadas, daVez) ?? daVez)
  }
  const provisorios = geral.provisorios + (publicado ? 0 : geral.bonus_campeao)

  return (
    <>
      {geral.bonus_campeao > 0 && (
        <p className={estilos.nota}>
          O total inclui {contar(geral.bonus_campeao, 'ponto', 'pontos')} pelo palpite de campeão.
        </p>
      )}
      {provisorios > 0 && (
        <p className={estilos.nota}>
          {provisorios === 1
            ? '1 ponto do total é provisório.'
            : `${provisorios} pontos do total são provisórios.`}
        </p>
      )}
      <h3 className={estilos.titulo}>Pontos por rodada</h3>
      <GraficoDeRodadas
        nome={geral.pessoa.nome}
        rodadas={rodadas}
        escolhida={rodada}
        aoEscolher={semSeletor ? undefined : escolher}
      />
      {rodada === null ? (
        <p role="status">Carregando a rodada…</p>
      ) : (
        <Rodada
          pessoaId={geral.pessoa.id}
          rodada={rodada}
          resumo={rodadas.find((x) => x.rodada === rodada)}
          aoMudar={semSeletor ? undefined : escolher}
        />
      )}
    </>
  )
}

/** Um jogo antecipado de uma rodada distante não conta. */
function ultimaDisputada(rodadas: RodadaDaPessoa[], ate: number): number | undefined {
  return rodadas.filter((x) => x.rodada <= ate && comecou(x.andamento)).at(-1)?.rodada
}

interface PropsRodada {
  pessoaId: number
  rodada: number
  resumo: RodadaDaPessoa | undefined
  aoMudar: ((rodada: number) => void) | undefined
}

function Rodada({ pessoaId, rodada, resumo: soma, aoMudar }: PropsRodada) {
  const titulo = soma
    ? `Rodada ${rodada}: ${contar(soma.total, 'ponto', 'pontos')}`
    : `Rodada ${rodada}`
  return (
    <section className={estilos.rodada} aria-label={`Rodada ${rodada}, jogo a jogo`}>
      {aoMudar ? (
        <SeletorDeRodada rodada={rodada} titulo={titulo} aoMudar={aoMudar} />
      ) : (
        <h3 className={estilos.titulo}>{titulo}</h3>
      )}
      {soma ? (
        <>
          <p className={estilos.situacao}>{explicarRodada(soma)}</p>
          <Jogos pessoaId={pessoaId} rodada={rodada} />
        </>
      ) : (
        <p className={estilos.situacao}>Esta rodada ainda não tem jogos.</p>
      )}
    </section>
  )
}

function Jogos({ pessoaId, rodada }: { pessoaId: number; rodada: number }) {
  const consulta = useRodadaDaPessoa(pessoaId, rodada)
  const souEu = useSessao().usuario?.id === pessoaId
  if (!consulta.data) return <Carregamento consulta={consulta} texto="Carregando os jogos…" />

  const { jogos, resumo: soma } = consulta.data
  const valendo = jogos.filter(({ situacao }) => situacao !== 'a_disputar')
  const faltam = jogos.length - valendo.length
  return (
    <>
      {valendo.map((item) => (
        <LinhaPontuada key={item.jogo.id} item={item} />
      ))}
      {faltam > 0 && (
        <div className={estilos.faltam}>
          <div>
            {faltam === 1 ? '1 jogo ainda não começou' : `${faltam} jogos ainda não começaram`}
            {souEu ? (
              <Link to={`/palpites?rodada=${rodada}`}>Ver meus palpites</Link>
            ) : (
              <small>Os palpites ficam ocultos até cada jogo começar.</small>
            )}
          </div>
          {soma.maximo_a_somar > 0 && (
            <PlacaPontos
              situacao_pontos="a_disputar"
              faixa={null}
              pontos={null}
              ate={soma.maximo_a_somar}
            />
          )}
        </div>
      )}
      {valendo.length > 0 && <LegendaDasPlacas />}
    </>
  )
}

function LinhaPontuada({ item }: { item: JogoPontuado }) {
  const { jogo, palpite, situacao, faixa, pontos } = item
  return (
    <Link to={`/jogos/${jogo.id}`} className={estilos.jogo}>
      <span>
        <strong>
          {jogo.mandante.nome} x {jogo.visitante.nome}
        </strong>
        <small>
          {descrever(jogo)}
          {jogo.corrigido && ', corrigido'}
        </small>
      </span>
      <span className={estilos.palpite}>
        {palpite ? `Palpite ${placar(palpite)}` : 'Sem palpite'}
      </span>
      <PlacaPontos situacao_pontos={situacao} faixa={faixa} pontos={pontos} />
    </Link>
  )
}

function descrever(jogo: Jogo): string {
  if (!temPlacar(jogo) || jogo.estado === 'cancelado') return resumo(jogo)
  const gols = `${jogo.gols_mandante} x ${jogo.gols_visitante}`
  if (jogo.estado === 'encerrado') return `Terminou ${gols}`
  if (jogo.estado === 'intervalo') return `Intervalo, ${gols}`
  return `${jogo.estado === 'ao_vivo' ? 'Ao vivo' : 'Interrompido'}, ${gols}`
}
