import { Link } from 'react-router-dom'
import { quando } from '../../shared/datas'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useSessao } from '../auth/sessao'
import { AvisoPlacaresParados } from '../jogos/AvisoPlacaresParados'
import { useJogosAoVivo, useSincronizacao } from '../jogos/consultas'
import { LinhaDoJogo } from '../jogos/LinhaDoJogo'
import { usePalpitesDasRodadas } from '../palpites/consultas'
import { useRegras } from '../regras/consultas'
import { maximoPorJogo } from '../regras/faixas'
import estilos from './Inicio.module.css'

/** Jogos ao vivo de qualquer rodada, com o meu palpite e os pontos provisórios. */
export function AcontecendoAgora() {
  const jogos = useJogosAoVivo().data ?? []
  const participa = useSessao().usuario?.participa !== false
  const { porJogo } = usePalpitesDasRodadas(
    jogos.map(({ rodada }) => rodada),
    participa,
  )
  const maximo = maximoPorJogo(useRegras().data)
  const atualizado = useSincronizacao().data?.ultima_atualizacao
  const telaLarga = useTelaLarga()

  // No celular, só ocupa espaço quando há jogo.
  if (jogos.length === 0 && !telaLarga) return null
  return (
    <section>
      <div className={estilos.titulo}>
        <h2>Acontecendo agora</h2>
        <Link to="/jogos">Ver todos os jogos</Link>
      </div>
      {jogos.length === 0 ? (
        <p>Nenhum jogo em andamento.</p>
      ) : (
        <>
          <AvisoPlacaresParados />
          {jogos.map((jogo) => {
            const item = participa ? porJogo.get(jogo.id) : undefined
            return (
              <LinhaDoJogo
                key={jogo.id}
                jogo={jogo}
                rodadaDaTela={jogo.rodada}
                meu={item && { item, naoSalvo: false }}
                maximo={maximo}
              />
            )
          })}
          <p className={estilos.nota}>
            Pontos provisórios até o fim de cada jogo.
            {atualizado && ` Atualizado ${quando(atualizado)}.`}
          </p>
        </>
      )}
    </section>
  )
}
