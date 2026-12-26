import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { dia, hora } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { useSessao } from '../auth/sessao'
import { useRegras } from '../regras/consultas'
import { AvisoDoCampeaoGuardado } from './AvisoDoCampeaoGuardado'
import estilos from './Campeao.module.css'
import { ehPassageira, useSituacaoDoCampeao } from './campeaoGuardado'
import { useEnvio } from './envio'
import { useCampeoesDeTodos, useClubes, useMeuCampeao, useSalvarCampeao } from './consultas'
import { ForaDoBolao } from './ForaDoBolao'
import type { MeuCampeao } from './tipos'

const TITULO = 'Quem vai ser campeão?'

interface Origem {
  /** Acabou de criar a conta pelo convite. */
  contaNova?: boolean
  voltarPara?: string
}

export function Campeao() {
  const { usuario } = useSessao()
  return usuario?.participa === false ? <ForaDoBolao titulo={TITULO} /> : <Escolha />
}

function Escolha() {
  useTitulo(TITULO)
  const { contaNova = false, voltarPara = '/mais' } = (useLocation().state ?? {}) as Origem
  const meu = useMeuCampeao()
  const bonus = useRegras().data?.bonus_campeao
  const { aberto, fecha_em } = meu.data ?? {}

  // Entrou no bolão com o campeonato em andamento: não há mais o que escolher.
  if (contaNova && aberto === false) return <Navigate to="/inicio" replace />

  const partes = []
  if (contaNova) partes.push('Sua conta está pronta.')
  if (bonus) partes.push(`Vale ${bonus} ${bonus === 1 ? 'ponto' : 'pontos'} no fim do campeonato.`)
  if (aberto) {
    const prazo = fecha_em ? `, em ${dia(fecha_em)}, às ${hora(fecha_em)}` : ''
    partes.push(`Você pode trocar até o primeiro jogo${prazo}.`)
  }

  return (
    <>
      <Topo
        titulo={TITULO}
        voltarPara={contaNova ? undefined : voltarPara}
        texto={partes.join(' ')}
      />
      <Conteudo>
        {!meu.data && <Carregamento consulta={meu} texto="Carregando seu palpite…" />}
        {meu.data &&
          (aberto ? <Aberto meu={meu.data} contaNova={contaNova} /> : <Fechado meu={meu.data} />)}
      </Conteudo>
    </>
  )
}

function Aberto({ meu, contaNova }: { meu: MeuCampeao; contaNova: boolean }) {
  const navegar = useNavigate()
  const clubes = useClubes()
  const salvar = useSalvarCampeao()
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const { campeao: envio } = useEnvio()
  const { guardado } = useSituacaoDoCampeao(envio)
  const salvo = guardado?.clube ?? meu.palpite?.clube
  const marcado = escolhido ?? salvo?.id
  const clube = clubes.data?.find(({ id }) => id === marcado)
  const jaSalvo = clube !== undefined && clube.id === salvo?.id
  const situacao = salvar.data?.situacao

  if (!clubes.data) return <Carregamento consulta={clubes} texto="Carregando os clubes…" />
  return (
    <>
      <div className={estilos.clubes} role="group" aria-label="Clubes">
        {clubes.data.map(({ id, nome }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === marcado}
            onClick={() => {
              if (salvar.isPending) return
              salvar.reset()
              setEscolhido(id)
            }}
          >
            {nome}
          </button>
        ))}
      </div>
      <div className={estilos.confirmar}>
        <AvisoDoCampeaoGuardado />
        {salvar.isError && !ehPassageira(salvar.error) && (
          <Aviso tipo="erro">{lerErro(salvar.error).mensagem}</Aviso>
        )}
        {situacao === 'conflito' && !jaSalvo && (
          <Aviso tipo="alerta">
            Você escolheu {salvar.data?.palpite?.clube.nome} em outro aparelho, e é o que está
            valendo. Para trocar, confirme de novo.
          </Aviso>
        )}
        {situacao === 'invalido' && <Aviso tipo="erro">{salvar.data?.mensagem}</Aviso>}
        {jaSalvo ? (
          !guardado && (
            <p role="status" style={{ margin: 0, color: 'var(--sucesso)', fontWeight: 800 }}>
              Salvo: {clube.nome} é o seu palpite de campeão.
            </p>
          )
        ) : (
          <Botao
            ocupado={salvar.isPending ? 'Salvando…' : !clube && 'Escolha um clube'}
            onClick={() =>
              clube &&
              salvar.mutate(
                {
                  clube_id: clube.id,
                  // No conflito, a resposta traz a versão nova: confirmar de novo vale como troca.
                  versao: salvar.data?.palpite?.versao ?? meu.palpite?.versao ?? 0,
                },
                {
                  onSuccess: ({ situacao }) => {
                    if (situacao !== 'confirmado') return
                    envio.descartar()
                    if (contaNova) void navegar('/inicio')
                  },
                  onError: (erro, { versao }) => {
                    if (ehPassageira(erro)) envio.guardar({ clube, versao })
                  },
                },
              )
            }
          >
            Confirmar {clube?.nome}
          </Botao>
        )}
        {contaNova && (
          <LinkBotao variante="texto" to="/inicio">
            {jaSalvo ? 'Ir para o Início' : 'Escolher depois'}
          </LinkBotao>
        )}
      </div>
    </>
  )
}

function Fechado({ meu }: { meu: MeuCampeao }) {
  const { usuario } = useSessao()
  const todos = useCampeoesDeTodos(true)
  return (
    <div className={estilos.fechado}>
      <p className={estilos.seu}>
        {meu.palpite
          ? `Seu campeão: ${meu.palpite.clube.nome}`
          : 'Você ficou sem palpite de campeão'}
      </p>
      {meu.fecha_em && <p className={estilos.nota}>Fechado em {dia(meu.fecha_em)}</p>}
      <h2 className={estilos.titulo}>Palpites de todos</h2>
      {!todos.data && <Carregamento consulta={todos} texto="Carregando os palpites…" />}
      {todos.data && !todos.data.revelado && (
        <p className={estilos.nota}>Aparecem quando o primeiro jogo começar.</p>
      )}
      {todos.data?.revelado && (
        <ul className={estilos.lista}>
          {todos.data.palpites.map(({ pessoa, clube }) => (
            <li key={pessoa.id}>
              <span>
                {pessoa.nome}
                {pessoa.id === usuario?.id && ' (você)'}
              </span>
              <strong>{clube.nome}</strong>
            </li>
          ))}
          {todos.data.sem_palpite.map((pessoa) => (
            <li key={pessoa.id}>
              <span>
                {pessoa.nome}
                {pessoa.id === usuario?.id && ' (você)'}
              </span>
              <span className={estilos.nota} style={{ margin: 0 }}>
                Sem palpite
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
