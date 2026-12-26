import estilos from './PlacaPontos.module.css'
import type { Pontuacao } from './tipos'

/** Placa cheia: definitivo. Meia placa: provisório. Tracejada: a disputar. */
export function PlacaPontos({ situacao_pontos: situacao, faixa, pontos }: Pontuacao) {
  if (situacao === 'sem_pontos') {
    return <span className={`${estilos.placa} ${estilos.aDisputar}`}>não vale</span>
  }
  if (pontos === null || situacao === 'a_disputar') {
    return <span className={`${estilos.placa} ${estilos.aDisputar}`}>a disputar</span>
  }
  const provisorio = situacao === 'provisorio'
  let cor = estilos.semPonto
  if (faixa) cor = faixa === 'placar_exato' ? estilos.exato : estilos.resultado
  const unidade = pontos === 1 ? 'ponto' : 'pontos'
  const tipo = provisorio ? 'provisório' : 'definitivo'
  return (
    <span
      role="img"
      aria-label={`${pontos} ${unidade} ${tipo}${pontos === 1 ? '' : 's'}`}
      className={`${estilos.placa} ${cor} ${provisorio ? estilos.provisorio : ''}`}
    >
      {pontos > 0 ? `+${pontos}` : pontos}
    </span>
  )
}
