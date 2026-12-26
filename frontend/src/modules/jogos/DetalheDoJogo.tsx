import { Link, useParams } from 'react-router-dom'
import { Carregamento } from '../../shared/components/Carregamento'
import { Voltar } from '../../shared/components/Voltar'
import { hora, nomeDoDia, quando } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { useSessao } from '../auth/sessao'
import { PalpitesDoJogo } from '../palpites/PalpitesDoJogo'
import { AvisoPlacaresParados } from './AvisoPlacaresParados'
import { useJogo, useSincronizacao } from './consultas'
import estilos from './DetalheDoJogo.module.css'
import { descreverMudanca, resumo, temPlacar } from './situacao'
import type { EstadoJogo, JogoDetalhe } from './tipos'

const EXPLICACOES: Partial<Record<EstadoJogo, string>> = {
  atrasado: 'Passou do horário e ainda não começou.',
  interrompido: 'Começou e parou antes do fim. O placar é o do momento da parada.',
  adiado: 'Não começou e mudou de data. Continua valendo para a rodada de origem.',
  cancelado: 'Não será mais jogado.',
}

export function DetalheDoJogo() {
  const { id = '' } = useParams()
  const consulta = useJogo(id)
  const jogo = consulta.data
  const ultima = useSincronizacao().data?.ultima_atualizacao
  useTitulo(jogo ? `${jogo.mandante.nome} x ${jogo.visitante.nome}` : 'Jogo')

  return (
    <>
      <header className={estilos.topo}>
        <div className={estilos.barra}>
          <Voltar para={jogo ? `/jogos?rodada=${jogo.rodada}` : '/jogos'} />
          {ultima && <span>Atualizado {quando(ultima)}</span>}
        </div>
        <h1 tabIndex={-1} className={jogo && estilos.confronto}>
          {jogo ? <Confronto jogo={jogo} /> : 'Jogo'}
        </h1>
        {jogo && <p className={estilos.situacao}>{resumo(jogo)}</p>}
      </header>
      <div className={estilos.conteudo}>
        <AvisoPlacaresParados />
        {jogo ? (
          <Dados jogo={jogo} />
        ) : (
          <Carregamento consulta={consulta} texto="Carregando o jogo…" />
        )}
      </div>
    </>
  )
}

function Confronto({ jogo }: { jogo: JogoDetalhe }) {
  return (
    <>
      <span>{jogo.mandante.nome}</span>
      {temPlacar(jogo) ? (
        <span className={estilos.placar}>
          <span className={estilos.gols}>{jogo.gols_mandante}</span>
          <span className="so-leitor"> x </span>
          <span className={estilos.gols}>{jogo.gols_visitante}</span>
        </span>
      ) : (
        <span className={estilos.horario}>
          {jogo.inicio && jogo.estado !== 'cancelado' ? hora(jogo.inicio) : 'x'}
        </span>
      )}
      <span>{jogo.visitante.nome}</span>
    </>
  )
}

function Dados({ jogo }: { jogo: JogoDetalhe }) {
  const admin = useSessao().usuario?.perfil === 'admin'
  const mudancas = jogo.historico
    .map((mudanca) => ({ texto: descreverMudanca(mudanca), em: mudanca.registrado_em }))
    .filter((mudanca) => mudanca.texto !== null)
    .reverse()

  return (
    <>
      {EXPLICACOES[jogo.estado] && <p className={estilos.explicacao}>{EXPLICACOES[jogo.estado]}</p>}
      {jogo.cancelamento_pendente && (
        <p className={estilos.explicacao}>
          A fonte dos resultados informou que este jogo foi cancelado. Falta o administrador
          confirmar.
        </p>
      )}
      {jogo.corrigido && (
        <p className={estilos.explicacao}>
          {temPlacar(jogo) ? 'Placar corrigido' : 'Situação corrigida'} pelo administrador.
        </p>
      )}
      {admin && (
        <Link to={`/admin/placar?jogo=${jogo.id}`} className={estilos.corrigir}>
          Corrigir este jogo
        </Link>
      )}
      <PalpitesDoJogo jogoId={jogo.id} />
      <dl className={estilos.dados}>
        <div>
          <dt>Rodada</dt>
          <dd>{jogo.rodada}</dd>
        </div>
        <div>
          <dt>Data</dt>
          <dd>
            {jogo.inicio ? `${nomeDoDia(jogo.inicio)}, às ${hora(jogo.inicio)}` : 'A definir'}
          </dd>
        </div>
        {jogo.estadio && (
          <div>
            <dt>Estádio</dt>
            <dd>{jogo.estadio}</dd>
          </div>
        )}
      </dl>
      {mudancas.length > 0 && (
        <section className={estilos.historico}>
          <h2>O que mudou neste jogo</h2>
          <ul className={estilos.mudancas}>
            {mudancas.map(({ texto, em }) => (
              <li key={em + texto}>
                {texto}
                <small>Registrado {quando(em)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
