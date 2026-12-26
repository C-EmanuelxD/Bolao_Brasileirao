import type { ReactNode } from 'react'
import { Carregamento } from '../../shared/components/Carregamento'
import { dia, hora, quando } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { usePremios } from '../pagamentos/consultas'
import { GolsDoPalpite } from '../palpites/GolsDoPalpite'
import { PlacaPontos } from '../palpites/PlacaPontos'
import type { Faixa } from '../palpites/tipos'
import { useRegras } from './consultas'
import { FAIXAS, maximoPorJogo } from './faixas'
import estilos from './Regras.module.css'
import type { Regras as DadosDasRegras } from './tipos'

const TITULO = 'Regras e prêmios'

export function Regras() {
  useTitulo(TITULO)
  const consulta = useRegras()
  const { data } = consulta
  return (
    <>
      <Topo
        titulo={TITULO}
        voltarPara="/mais"
        texto={data?.atualizado_em && `Última mudança ${quando(data.atualizado_em)}.`}
      />
      <Conteudo>
        {data ? (
          <div className={estilos.colunas}>
            <div>
              <Pontos regras={data} />
              <QuandoValem regras={data} />
            </div>
            <div>
              <Prazos regras={data} />
              <ForaDoPlano />
              <Premios regras={data} />
              <Desempate />
            </div>
          </div>
        ) : (
          <Carregamento consulta={consulta} texto="Carregando as regras…" />
        )}
      </Conteudo>
    </>
  )
}

function Pontos({ regras }: { regras: DadosDasRegras }) {
  const ligadas = FAIXAS.filter(({ faixa }) => regras[faixa] !== null)
  return (
    <section>
      <h2>Quanto vale cada palpite</h2>
      <div className={`${estilos.palpite} ${estilos.jogo}`}>
        <GolsDoPalpite gols={[2, 1]} faixa="placar" />
        <span>Se o jogo termina 2 x 1, o palpite…</span>
      </div>
      {ligadas.map(({ faixa, exemplo, regra, detalhe }) => (
        <LinhaDePontos
          key={faixa}
          exemplo={exemplo}
          faixa={faixa}
          titulo={regra}
          texto={detalhe}
          pontos={regras[faixa] ?? 0}
        />
      ))}
      <LinhaDePontos
        exemplo={[0, 2]}
        faixa={null}
        titulo={regras.resultado === null ? 'Errou o placar' : 'Errou o resultado'}
        texto="Ou não palpitou"
        pontos={0}
      />
      {regras.bonus_campeao !== null && (
        <LinhaDePontos
          titulo="Acertou o campeão brasileiro"
          texto="Somado no fim do campeonato"
          pontos={regras.bonus_campeao}
        />
      )}
    </section>
  )
}

interface PropsLinha {
  exemplo?: [number, number]
  faixa?: Faixa | null
  titulo: string
  texto: string
  pontos: number
}

function LinhaDePontos({ exemplo, faixa = null, titulo, texto, pontos }: PropsLinha) {
  return (
    <div className={estilos.palpite}>
      {exemplo && <GolsDoPalpite gols={exemplo} faixa={faixa} />}
      <span className={estilos.texto}>
        <strong>{titulo}</strong>
        <small>{texto}</small>
      </span>
      <b className={estilos.valor}>
        {pontos}
        <span className="so-leitor"> {pontos === 1 ? 'ponto' : 'pontos'}</span>
      </b>
    </div>
  )
}

function QuandoValem({ regras }: { regras: DadosDasRegras }) {
  const maximo = maximoPorJogo(regras)
  const faixa = FAIXAS.find((f) => regras[f.faixa] !== null)?.faixa ?? null
  return (
    <section>
      <h2>Quando os pontos valem</h2>
      <Situacao titulo="Placa cheia: definitivo" texto="O jogo acabou">
        <PlacaPontos situacao_pontos="definitivo" faixa={faixa} pontos={maximo} />
      </Situacao>
      <Situacao titulo="Meia placa: provisório" texto="O jogo está rolando ou parou no meio">
        <PlacaPontos situacao_pontos="provisorio" faixa={faixa} pontos={maximo} />
      </Situacao>
      <Situacao titulo="Placa tracejada: a disputar" texto="O jogo ainda não começou">
        <PlacaPontos situacao_pontos="a_disputar" faixa={null} pontos={null} ate={maximo} />
      </Situacao>
    </section>
  )
}

function Situacao({
  titulo,
  texto,
  children,
}: Record<'titulo' | 'texto', string> & { children: ReactNode }) {
  return (
    <div className={estilos.situacao}>
      <span>{children}</span>
      <span>
        <strong>{titulo}</strong>
        <small>{texto}</small>
      </span>
    </div>
  )
}

function Prazos({ regras }: { regras: DadosDasRegras }) {
  const { travado, trava_em, pagamento_ate, rodada_limite_pagamento: limite } = regras
  let campeao = trava_em ? `Até o 1º jogo, em ${dia(trava_em)}` : 'Até o 1º jogo'
  if (travado) campeao = trava_em ? `Fechou em ${dia(trava_em)}` : 'Fechado'
  let pagamento = 'Sem limite'
  if (limite !== null) {
    pagamento = pagamento_ate
      ? `Até ${dia(pagamento_ate)}, às ${hora(pagamento_ate)}`
      : `Até a rodada ${limite}`
  }
  return (
    <section>
      <h2>Prazos</h2>
      <dl className={estilos.lista}>
        <Item nome="Placar de cada jogo" valor="Até o horário marcado" />
        <Item nome="Campeão brasileiro" valor={campeao} />
        <Item nome="Pagamento da inscrição" valor={pagamento} />
      </dl>
    </section>
  )
}

function ForaDoPlano() {
  return (
    <section>
      <h2>Quando o jogo não segue o plano</h2>
      <dl className={estilos.lista}>
        <Item nome="Atrasou no mesmo dia" valor="Palpite continua fechado" />
        <Item nome="Foi adiado para outra data" valor="Palpite reabre" />
        <Item nome="Parou no meio" valor="Pontos ficam provisórios" />
        <Item nome="Foi cancelado" valor="Ninguém pontua" />
      </dl>
    </section>
  )
}

function Premios({ regras }: { regras: DadosDasRegras }) {
  const { data } = usePremios()
  const { inscricao_centavos: inscricao, taxa } = regras
  const partes = [regras.premio_primeiro, regras.premio_segundo, regras.premio_terceiro]
  const arrecadado = data?.arrecadado_centavos ?? 0
  const notas = [
    arrecadado > 0
      ? `Calculado sobre ${dinheiro(arrecadado)} já pagos${taxa > 0 ? `, menos ${taxa}% de taxa do administrador` : ''}.`
      : `Os valores aparecem depois do primeiro pagamento confirmado${taxa > 0 ? `, já sem a taxa de ${taxa}% do administrador` : ''}.`,
    inscricao === null
      ? 'O valor da inscrição ainda não foi definido.'
      : `A inscrição custa ${dinheiro(inscricao)}.`,
    'Só recebe prêmio quem pagou.',
  ]
  return (
    <section>
      <h2>Prêmios</h2>
      <dl className={estilos.lista}>
        {partes.map((parte, i) => {
          const valor = data?.premios.find(({ lugar }) => lugar === i + 1)?.valor_centavos
          return arrecadado > 0 && valor !== undefined ? (
            <Item key={i} nome={`${i + 1}º lugar, ${parte}%`} valor={dinheiro(valor)} />
          ) : (
            <Item key={i} nome={`${i + 1}º lugar`} valor={`${parte}%`} />
          )
        })}
      </dl>
      <p className={estilos.nota}>{notas.join(' ')}</p>
    </section>
  )
}

function Desempate() {
  return (
    <section>
      <h2>Se houver empate no ranking</h2>
      <ol className={estilos.desempate}>
        <li>Mais placares exatos</li>
        <li>Mais resultados certos</li>
        <li>Quem acertou o campeão</li>
        <li>Continua empatado? O prêmio é dividido</li>
      </ol>
    </section>
  )
}

function Item({ nome, valor }: Record<'nome' | 'valor', string>) {
  return (
    <div>
      <dt>{nome}</dt>
      <dd>{valor}</dd>
    </div>
  )
}
