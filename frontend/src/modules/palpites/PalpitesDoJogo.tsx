import { LinkBotao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { dia, hora } from '../../shared/datas'
import { useSessao } from '../auth/sessao'
import { useRegras } from '../regras/consultas'
import { FAIXAS, maximoPorJogo } from '../regras/faixas'
import { usePalpitesDoJogo } from './consultas'
import { PlacaPontos } from './PlacaPontos'
import estilos from './PalpitesDoJogo.module.css'
import { placar } from './rodada'
import type { PalpiteDePessoa, PalpitesDoJogo as Dados, Pontuacao } from './tipos'

/** O palpite da pessoa e, depois que o jogo começa, os de todos. */
export function PalpitesDoJogo({ jogoId }: { jogoId: number }) {
  const consulta = usePalpitesDoJogo(jogoId)
  const { usuario } = useSessao()
  const dados = consulta.data
  if (!dados) return <Carregamento consulta={consulta} texto="Carregando os palpites…" />
  return (
    <>
      {usuario?.participa !== false && <MeuPalpite dados={dados} euId={usuario?.id} />}
      {dados.revelado ? (
        <DeTodos dados={dados} euId={usuario?.id} />
      ) : (
        dados.jogo.estado !== 'cancelado' && (
          <p className={estilos.ocultos}>Os dos outros aparecem quando o jogo começar.</p>
        )
      )}
    </>
  )
}

interface Props {
  dados: Dados
  euId: number | undefined
}

function MeuPalpite({ dados, euId }: Props) {
  const maximo = maximoPorJogo(useRegras().data)
  const { jogo, meu_palpite: meu } = dados
  const pontuacao: Pontuacao = {
    situacao_pontos: dados.situacao_pontos,
    faixa: null,
    pontos: null,
    ...pontosDe(dados.palpites.find(({ pessoa }) => pessoa.id === euId)),
  }
  const { titulo, texto } = descrever(dados, pontuacao, maximo)

  return (
    <section className={estilos.meu} aria-label="Seu palpite">
      <div className={estilos.resumo}>
        {meu && (
          <div className={`${estilos.gols} ${estilos[tomDa(pontuacao)]}`}>
            <span>{meu.gols_mandante}</span>
            <span className="so-leitor"> x </span>
            <span>{meu.gols_visitante}</span>
          </div>
        )}
        <div>
          <h2>{titulo}</h2>
          {texto && <p>{texto}</p>}
        </div>
      </div>
      {jogo.palpite_aberto && (
        <div className={estilos.palpitar}>
          <LinkBotao
            variante={meu ? 'contorno' : 'principal'}
            to={`/palpites?rodada=${jogo.rodada}`}
          >
            {meu ? 'Mudar o palpite' : 'Palpitar'}
          </LinkBotao>
        </div>
      )}
    </section>
  )
}

const pontosDe = (palpite: PalpiteDePessoa | undefined) =>
  palpite && { faixa: palpite.faixa, pontos: palpite.pontos }

function tomDa({ situacao_pontos: situacao, faixa, pontos }: Pontuacao) {
  if (pontos === null || situacao === 'sem_pontos' || situacao === 'a_disputar') return 'aDisputar'
  const cor = faixa === null ? 'Errando' : faixa === 'placar_exato' ? 'Exato' : 'Resultado'
  return `${situacao}${cor}`
}

function descrever(
  { jogo, meu_palpite: meu, revelado }: Dados,
  { situacao_pontos: situacao, faixa, pontos }: Pontuacao,
  maximo: number | null,
): { titulo: string; texto?: string } {
  if (situacao === 'sem_pontos') {
    return {
      titulo: meu ? 'Seu palpite não conta' : 'Você não palpitou',
      texto: 'Jogo cancelado não dá pontos a ninguém.',
    }
  }
  if (jogo.palpite_aberto) {
    const prazo = jogo.prazo_palpite
      ? `até ${dia(jogo.prazo_palpite)}, às ${hora(jogo.prazo_palpite)}`
      : 'até o jogo começar'
    return meu
      ? { titulo: 'Seu palpite', texto: `Pode mudar ${prazo}.` }
      : { titulo: 'Você ainda não palpitou', texto: `Dá para palpitar ${prazo}.` }
  }
  if (!meu) return { titulo: 'Você não palpitou', texto: 'O prazo deste jogo terminou.' }
  if (!revelado || pontos === null) {
    return {
      titulo: 'Seu palpite',
      texto: maximo === null ? 'O prazo terminou.' : `O prazo terminou. Vale até ${maximo} pontos.`,
    }
  }
  const quantos = `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}`
  const plural = pontos === 1 ? '' : 's'
  const provisorio = situacao === 'provisorio'
  const acerto = FAIXAS.find((f) => f.faixa === faixa)?.acerto
  let titulo = provisorio ? 'Você está errando' : 'Você errou'
  if (faixa === 'placar_exato') {
    titulo = provisorio ? 'Você está cravando o placar' : 'Você cravou o placar'
  } else if (acerto) {
    titulo = provisorio ? `Você está acertando ${acerto}` : `Você acertou ${acerto}`
  }
  return {
    titulo,
    texto: provisorio
      ? `${quantos} provisório${plural}, até o jogo acabar`
      : `${quantos} definitivo${plural}`,
  }
}

interface Grupo {
  nome: string
  placa?: Pontuacao
  palpites: PalpiteDePessoa[]
  semPalpite: Dados['sem_palpite']
}

function DeTodos({ dados, euId }: Props) {
  const grupos = agrupar(dados)
  if (grupos.length === 0) return <p className={estilos.ocultos}>Ninguém palpitou neste jogo.</p>

  const quem = (pessoa: { id: number; nome: string }) =>
    pessoa.id === euId ? <strong>Você</strong> : <span>{pessoa.nome}</span>
  // A própria pessoa vem primeiro no grupo dela.
  const euPrimeiro = (a: { id: number }, b: { id: number }) =>
    Number(b.id === euId) - Number(a.id === euId)

  return (
    <div className={estilos.grupos}>
      {grupos.map(({ nome, placa, palpites, semPalpite }) => (
        <section key={nome}>
          <div className={estilos.alto}>
            <h2>{nome}</h2>
            {placa && <PlacaPontos {...placa} />}
          </div>
          <ul>
            {palpites
              .toSorted((a, b) => euPrimeiro(a.pessoa, b.pessoa))
              .map((palpite) => (
                <li key={palpite.pessoa.id}>
                  {quem(palpite.pessoa)}
                  <span className={estilos.placar}>{placar(palpite)}</span>
                </li>
              ))}
            {semPalpite.toSorted(euPrimeiro).map((pessoa) => (
              <li key={pessoa.id}>
                {quem(pessoa)}
                <span className={estilos.discreto}>Não palpitou</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Um grupo por faixa, da que vale mais à que vale menos. Quem não palpitou fica com quem errou. */
function agrupar({ palpites, sem_palpite: semPalpite, situacao_pontos }: Dados): Grupo[] {
  const valendo = situacao_pontos === 'definitivo' || situacao_pontos === 'provisorio'
  if (!valendo) {
    return palpites.length + semPalpite.length > 0
      ? [{ nome: 'Palpites', palpites, semPalpite }]
      : []
  }
  const grupos: Grupo[] = FAIXAS.map(({ faixa, nome }) => {
    const daFaixa = palpites.filter((palpite) => palpite.faixa === faixa)
    return {
      nome,
      placa: { situacao_pontos, faixa, pontos: daFaixa[0]?.pontos ?? null },
      palpites: daFaixa,
      semPalpite: [],
    }
  })
  grupos.push({
    nome: situacao_pontos === 'provisorio' ? 'Errando' : 'Erraram',
    placa: { situacao_pontos, faixa: null, pontos: 0 },
    palpites: palpites.filter((palpite) => palpite.faixa === null),
    semPalpite,
  })
  return grupos.filter((grupo) => grupo.palpites.length + grupo.semPalpite.length > 0)
}
