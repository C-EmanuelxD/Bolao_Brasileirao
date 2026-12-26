import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Botao } from '../../shared/components/Botao'
import { Icone } from '../../shared/components/Icone'
import { Selecao } from '../../shared/components/Selecao'
import { useClubes } from '../palpites/consultas'
import { contar } from '../ranking/textos'
import { useRegras } from '../regras/consultas'
import estilos from './EncerrarBolao.module.css'
import { explicarItem, juntarNomes } from './textos'
import type { Conferencia, ItemDaConferencia } from './tipos'

const JOGOS_A_VISTA = 5

interface PropsItem {
  certo?: boolean
  /** Sem resolver, não dá para publicar. */
  impede?: boolean
  titulo: string
  texto: string
  children?: ReactNode
}

export function Item({ certo = false, impede = false, titulo, texto, children }: PropsItem) {
  return (
    <li className={certo ? estilos.certo : estilos.atencao}>
      <Icone nome={certo ? 'certo' : 'alerta'} />
      <div>
        <strong>
          {impede && <span className={estilos.impede}>Impede: </span>}
          {titulo}
        </strong>
        {texto && <p>{texto}</p>}
        {children}
      </div>
    </li>
  )
}

export function ItemDaLista({ item, impede }: { item: ItemDaConferencia; impede?: boolean }) {
  const { titulo, texto, atalho } = explicarItem(item)
  const [todos, setTodos] = useState(false)
  // Os recentes são só para saber: não há o que resolver em cada um.
  const jogos = item.tipo === 'jogo_recente' ? [] : item.jogos
  const mostrados = todos ? jogos : jogos.slice(0, JOGOS_A_VISTA)
  const resto = item.total - mostrados.length
  return (
    <Item impede={impede} titulo={titulo} texto={texto}>
      {mostrados.map(({ id, mandante, visitante, rodada }) => (
        <Link key={id} to={`/admin/placar?jogo=${id}`} className={estilos.jogo}>
          {mandante.nome} x {visitante.nome}, rodada {rodada}
        </Link>
      ))}
      {jogos.length > 0 &&
        resto > 0 &&
        (mostrados.length < jogos.length ? (
          <Botao variante="texto" onClick={() => setTodos(true)}>
            Ver mais {jogos.length - mostrados.length}
          </Botao>
        ) : (
          <p>E mais {contar(resto, 'jogo', 'jogos')}.</p>
        ))}
      {atalho && (
        <Link to={atalho.para} className={estilos.jogo}>
          {atalho.nome}
        </Link>
      )}
    </Item>
  )
}

interface PropsCampeao {
  dados: Conferencia
  terminou: boolean
  aoEscolher: (id: number | null) => void
}

/** Vem o 1º da tabela. Se ela estiver errada ou incompleta, o administrador escolhe. */
export function CampeaoAConfirmar({ dados, terminou, aoEscolher }: PropsCampeao) {
  const { campeao, campeao_sugerido: sugerido, acertaram_campeao: acertaram } = dados
  const clubes = useClubes().data
  const bonus = useRegras().data?.bonus_campeao
  const [trocando, setTrocando] = useState(false)
  // Com o campeonato em andamento, ainda não há campeão a confirmar.
  if (!terminou) return null

  let texto = 'A tabela do Brasileirão está incompleta. Escolha quem ganhou.'
  if (campeao) {
    texto = acertaram.length ? `Acertaram: ${juntarNomes(acertaram)}` : 'Ninguém acertou'
    if (bonus && acertaram.length) {
      texto = `${contar(bonus, 'ponto somado', 'pontos somados')} para ${juntarNomes(acertaram)}`
    }
  }
  return (
    <Item
      certo={campeao !== null}
      impede={campeao === null}
      titulo={campeao ? `${campeao.nome} campeão brasileiro` : 'Falta o campeão brasileiro'}
      texto={texto}
    >
      {trocando || !campeao || campeao.id !== sugerido?.id ? (
        <Selecao
          rotulo="Campeão brasileiro"
          value={campeao?.id ?? ''}
          onChange={({ target }) => aoEscolher(target.value ? Number(target.value) : null)}
        >
          {!campeao && <option value="">Escolha o clube</option>}
          {clubes?.map(({ id, nome }) => (
            <option key={id} value={id}>
              {nome}
              {id === sugerido?.id && ' (1º da tabela)'}
            </option>
          ))}
        </Selecao>
      ) : (
        <Botao variante="texto" onClick={() => setTrocando(true)}>
          Foi outro clube
        </Botao>
      )}
    </Item>
  )
}
