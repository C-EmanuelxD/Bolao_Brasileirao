import { LinhaDeMenu } from '../../shared/components/LinhaDeMenu'
import { dia, quando } from '../../shared/datas'
import { useAgora } from '../../shared/hooks/useAgora'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { useEsperando } from '../administracao/esperando'
import { BotaoSair } from '../auth/BotaoSair'
import { useSessao } from '../auth/sessao'
import { useResultado } from '../encerramento/consultas'
import { quemVenceu } from '../encerramento/textos'
import { useInscricao } from '../pagamentos/consultas'
import { useMeuCampeao } from '../palpites/consultas'
import { useRegras } from '../regras/consultas'
import estilos from './Mais.module.css'

export function Mais() {
  useTitulo('Mais')
  const { usuario } = useSessao()

  return (
    <>
      <Topo titulo="Mais" />
      <Conteudo>
        {usuario && usuario.participa !== false && (
          <>
            <LinhaDoCampeao />
            <LinhaDeMenu
              para={`/ranking/${usuario.id}`}
              titulo="Meus pontos"
              texto="Rodada a rodada, jogo a jogo"
            />
          </>
        )}
        <LinhaDasRegras />
        <LinhaDoResultado />
        <LinhaDaConta participa={usuario?.participa !== false} />
        {usuario?.perfil === 'admin' && (
          <section>
            <h2 className={estilos.titulo}>Administração</h2>
            <p className={estilos.texto}>Só administradores veem esta parte.</p>
            <LinhaDaAdministracao />
          </section>
        )}
        <div className={estilos.sair}>
          <BotaoSair variante="texto" />
        </div>
      </Conteudo>
    </>
  )
}

function LinhaDaAdministracao() {
  const { resumo } = useEsperando()
  return (
    <LinhaDeMenu
      para="/admin"
      titulo="Administrar o bolão"
      texto={resumo || 'Participantes, placares, regras e histórico'}
    />
  )
}

const SITUACOES = {
  pendente: 'inscrição pendente',
  aguardando: 'pagamento aguardando confirmação',
  nao_encontrado: 'pagamento não encontrado',
  pago: 'inscrição paga',
}

function LinhaDaConta({ participa }: { participa: boolean }) {
  const { data } = useInscricao(participa)
  let texto = 'Nome e senha'
  // Antes de haver um valor, não há o que pagar.
  if (data?.situacao && (data.inscricao_centavos !== null || data.situacao === 'pago')) {
    texto = `Nome, senha e ${SITUACOES[data.situacao]}`
  }
  return <LinhaDeMenu para="/conta" titulo="Minha conta" texto={texto} />
}

const UMA_SEMANA = 7 * 24 * 60 * 60 * 1000

function LinhaDasRegras() {
  const mudou = useRegras().data?.atualizado_em
  const agora = useAgora()
  const recente = mudou && agora - Date.parse(mudou) < UMA_SEMANA
  return (
    <LinhaDeMenu
      para="/regras"
      titulo="Regras e prêmios"
      texto={recente ? `Mudaram ${quando(mudou)}` : 'Pontos, prazos e prêmios'}
    />
  )
}

function LinhaDoResultado() {
  const { data } = useResultado()
  return (
    <LinhaDeMenu
      para="/resultado"
      titulo="Resultado final"
      texto={data?.homologado_em ? quemVenceu(data) : 'Disponível no fim do campeonato'}
    />
  )
}

function LinhaDoCampeao() {
  const { data } = useMeuCampeao()
  let texto = 'Quem vai ficar com o título'
  if (data) {
    const prazo = data.fecha_em
      ? `, ${data.aberto ? 'aberto até' : 'fechado em'} ${dia(data.fecha_em)}`
      : ''
    texto = `${data.palpite?.clube.nome ?? 'Sem palpite'}${prazo}`
  }
  return <LinhaDeMenu para="/campeao" titulo="Palpite de campeão" texto={texto} />
}
