import { Carregamento } from '../../shared/components/Carregamento'
import { quando } from '../../shared/datas'
import { useClassificacao } from './consultas'
import estilos from './TabelaClassificacao.module.css'

/** As zonas (Libertadores, rebaixamento) entram quando o servidor informar as vagas. */
export function TabelaClassificacao() {
  const classificacao = useClassificacao()
  const linhas = classificacao.data

  if (!linhas) return <Carregamento consulta={classificacao} texto="Carregando a classificação…" />
  if (linhas.length === 0) return <p className={estilos.nota}>A classificação ainda não saiu.</p>
  return (
    <>
      <table className={estilos.tabela}>
        <thead>
          <tr>
            <th scope="col">Pos.</th>
            <th scope="col">Clube</th>
            <th scope="col">Pontos</th>
            <th scope="col">Jogos</th>
            <th scope="col">Vit.</th>
            <th scope="col">Saldo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.clube.id}>
              <td>{linha.posicao}</td>
              <th scope="row">{linha.clube.nome}</th>
              <td className={estilos.pontos}>{linha.pontos}</td>
              <td>{linha.jogos}</td>
              <td>{linha.vitorias}</td>
              <td>{comSinal(linha.saldo_gols)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={estilos.nota}>Atualizada {quando(linhas[0].atualizado_em)}.</p>
    </>
  )
}

function comSinal(saldo: number): string {
  if (saldo > 0) return `+${saldo}`
  return saldo < 0 ? `−${-saldo}` : '0'
}
