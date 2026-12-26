import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { LinkBotao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Placa } from '../../shared/components/Placa'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { contar } from '../ranking/textos'
import { useRegras } from '../regras/consultas'
import { useResultado } from './consultas'
import { Podio } from './Podio'
import estilos from './ResultadoFinal.module.css'
import { podioEPremiados, quemVenceu, sobreOCampeao } from './textos'
import type { LinhaFinal, Resultado } from './tipos'

const TITULO = 'Resultado final'
const VARIAS_LINHAS = 24

export function ResultadoFinal() {
  useTitulo(TITULO)
  const consulta = useResultado()
  const { data } = consulta
  if (data?.homologado_em) return <Publicado resultado={data} />
  return (
    <>
      <Topo titulo={TITULO} voltarPara="/mais" />
      <Conteudo>
        {data ? (
          <div className={estilos.espera}>
            <p>
              O vencedor ainda não foi divulgado. Ele aparece aqui no fim do campeonato, depois que
              o administrador conferir tudo.
            </p>
            <LinkBotao to="/ranking" variante="contorno">
              Ver ranking
            </LinkBotao>
          </div>
        ) : (
          <Carregamento consulta={consulta} texto="Carregando o resultado…" />
        )}
      </Conteudo>
    </>
  )
}

function Publicado({ resultado }: { resultado: Resultado }) {
  const bonus = useRegras().data?.bonus_campeao
  const { podio, premiados, minha_linha: minha, campeao, acertaram_campeao } = resultado
  const titulo = quemVenceu(resultado)
  const vencedor = podio.find(({ posicao }) => posicao === 1)
  const linhas = [...podio, ...premiados.filter(({ posicao }) => posicao > 3)]
  const pulou = podioEPremiados(podio).some(({ premio_centavos }) => premio_centavos === null)
  // O nome é a maior coisa da tela: a letra diminui até a palavra mais longa caber.
  const maior = Math.max(...titulo.split(' ').map((palavra) => palavra.length))
  const estilo = { '--letras': maior } as CSSProperties

  return (
    <div className={estilos.tela}>
      <div className={estilos.vencedor}>
        <p>Resultado final do bolão 2027</p>
        <h1
          tabIndex={-1}
          style={estilo}
          className={titulo.length > VARIAS_LINHAS ? estilos.longo : undefined}
        >
          {titulo}
        </h1>
        {vencedor && (
          <p className={estilos.pontos}>
            <Placa texto={String(vencedor.total)} />
            <span className="so-leitor">{contar(vencedor.total, 'ponto', 'pontos')}</span>
            <span aria-hidden="true">{vencedor.total === 1 ? 'ponto' : 'pontos'}</span>
          </p>
        )}
      </div>
      <div>
        <Podio linhas={linhas} claro />
        {pulou && linhas.some(({ premio_centavos }) => premio_centavos !== null) && (
          <p className={estilos.nota}>Só recebe prêmio quem pagou a inscrição.</p>
        )}
        <p className={estilos.resumo}>
          {minha && <strong>{minhaPosicao(minha)}</strong>}
          {campeao && sobreOCampeao(campeao, acertaram_campeao, bonus)}
        </p>
        <Link to="/ranking" className={estilos.ranking}>
          Ver ranking completo
        </Link>
      </div>
    </div>
  )
}

function minhaPosicao({ posicao, total }: LinhaFinal): string {
  return `Você terminou em ${posicao}º, com ${contar(total, 'ponto', 'pontos')}.`
}
