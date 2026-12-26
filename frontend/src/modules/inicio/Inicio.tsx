import { Carregamento } from '../../shared/components/Carregamento'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo } from '../../shared/layout/Topo'
import { ULTIMA_RODADA } from '../../shared/rodada'
import { useSessao } from '../auth/sessao'
import { useResultado } from '../encerramento/consultas'
import type { Resultado } from '../encerramento/tipos'
import { useRodadaAtual } from '../jogos/consultas'
import { andamento } from '../jogos/situacao'
import { Inscricao } from '../pagamentos/Inscricao'
import { AvisoDoCampeaoGuardado } from '../palpites/AvisoDoCampeaoGuardado'
import { AvisoAdiados } from '../palpites/AvisoAdiados'
import { AvisoNaoSalvos } from '../palpites/AvisoNaoSalvos'
import { useRodadaDePalpites } from '../palpites/consultas'
import { AcontecendoAgora } from './AcontecendoAgora'
import { AvisoDoCampeao } from './AvisoDoCampeao'
import { Destaque } from './Destaque'
import estilos from './Inicio.module.css'
import { LinhaDoCampeao } from './LinhaDoCampeao'
import { MinhaPosicao } from './MinhaPosicao'
import { ResultadoPublicado } from './ResultadoPublicado'

export function Inicio() {
  useTitulo('Início')
  const { usuario } = useSessao()
  const resultado = useResultado().data
  if (resultado?.homologado_em) return <Encerrado resultado={resultado} />
  return usuario?.participa === false ? <SoOrganiza /> : <Participante />
}

function Encerrado({ resultado }: { resultado: Resultado }) {
  return (
    <>
      <ResultadoPublicado resultado={resultado} />
      <Conteudo>
        <MinhaPosicao />
      </Conteudo>
    </>
  )
}

function Participante() {
  const consulta = useRodadaDePalpites(null)
  const telaLarga = useTelaLarga()
  const { data } = consulta

  const inscricao = <Inscricao soPendente />
  const posicao = <MinhaPosicao />
  const jogos = <AcontecendoAgora />
  const campeao = <LinhaDoCampeao />

  return (
    <>
      {data ? (
        <Destaque
          key={data.rodada}
          dados={data}
          recebidos={consulta.dataUpdatedAt}
          alto={<Saudacao rodada={data.rodada} />}
        />
      ) : (
        <header className={estilos.destaque}>
          <Saudacao />
          <h1 tabIndex={-1}>Início</h1>
        </header>
      )}
      <Conteudo>
        {!data && <Carregamento consulta={consulta} texto="Carregando seus palpites…" />}
        <AvisoNaoSalvos rodada={null} />
        <AvisoDoCampeaoGuardado />
        <AvisoDoCampeao />
        {data && <AvisoAdiados rodada={data.rodada} soSemPalpite />}
        {telaLarga ? (
          <div className={estilos.colunas}>
            <div>
              {jogos}
              {campeao}
            </div>
            <div>
              {inscricao}
              {posicao}
            </div>
          </div>
        ) : (
          <>
            {inscricao}
            {posicao}
            {jogos}
            {campeao}
          </>
        )}
      </Conteudo>
    </>
  )
}

/** Administrador fora do bolão: acompanha, mas não palpita. */
function SoOrganiza() {
  const { data } = useRodadaAtual()
  return (
    <>
      <header className={estilos.destaque}>
        <Saudacao />
        <h1 tabIndex={-1}>{data ? `Rodada ${data.rodada}` : 'Início'}</h1>
        {data && <p>{andamento(data.jogos)} Você organiza o bolão, sem palpitar.</p>}
      </header>
      <Conteudo>
        <div className={estilos.colunas}>
          <AcontecendoAgora />
          <MinhaPosicao />
        </div>
      </Conteudo>
    </>
  )
}

function Saudacao({ rodada }: { rodada?: number }) {
  const { usuario } = useSessao()
  return (
    <div className={estilos.saudacao}>
      <strong>Oi, {usuario?.nome.split(' ')[0]}</strong>
      {rodada && (
        <span>
          Rodada {rodada} de {ULTIMA_RODADA}
        </span>
      )}
    </div>
  )
}
