import { dia, hora } from '../../shared/datas'
import { descrever, escrever, type Nomes } from './alteracoes'
import estilos from './Historico.module.css'
import type { Registro } from './tipos'

export function ItemDoHistorico({ registro, nomes }: { registro: Registro; nomes: Nomes }) {
  const { administrador, momento, motivo } = registro
  const { titulo, mudancas } = descrever(registro, nomes)
  return (
    <article className={estilos.item}>
      <h3>{titulo}</h3>
      {mudancas.map((mudanca) => (
        <p key={mudanca.nome}>{escrever(mudanca)}</p>
      ))}
      {motivo && <p>Motivo: {motivo}</p>}
      <small>
        {administrador}, {dia(momento)} às {hora(momento)}
      </small>
    </article>
  )
}
