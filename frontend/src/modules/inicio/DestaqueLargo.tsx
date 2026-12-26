import { useState } from 'react'
import { LinkBotao } from '../../shared/components/Botao'
import { chaveDoDia, hora, nomeDoDia } from '../../shared/datas'
import { useDigitacao } from '../palpites/digitacao'
import { useSituacaoDosEnvios } from '../palpites/envio'
import { LinhaDePalpite } from '../palpites/LinhaDePalpite'
import { duracao, golsNaTela, podeEditar } from '../palpites/rodada'
import type { Jogo } from '../jogos/tipos'
import type { PropsDoDestaque } from './Destaque'
import { SemVazios } from './DestaqueEstreito'
import estilos from './Inicio.module.css'
import { confronto, faltamPalpites } from './textos'
import { tituloSemVazios } from './titulo'

const QUANTOS = 3

/** No computador, os três próximos jogos sem palpite, com campos comuns. */
export function DestaqueLargo(props: PropsDoDestaque) {
  const { itens, editaveis, faltam, agora } = props
  const { rascunhos } = useSituacaoDosEnvios()
  const semPalpite = editaveis.filter(({ jogo, palpite }) => !palpite && !rascunhos.has(jogo.id))
  const proximos = (semPalpite.length > 0 ? semPalpite : editaveis)
    .slice(0, QUANTOS)
    .map(({ jogo }) => jogo.id)
  // A lista não muda enquanto a pessoa digita: a linha preenchida continua à vista.
  const [ids, setIds] = useState(proximos)
  const linhas = ids.flatMap((id) => {
    const item = itens.find(({ jogo }) => jogo.id === id)
    const visivel = item && (podeEditar(item, rascunhos) || rascunhos.has(id))
    return visivel ? [item] : []
  })
  if (linhas.length === 0 && proximos.length > 0) setIds(proximos)

  const digitacao = useDigitacao(linhas.filter((item) => podeEditar(item, rascunhos)))
  const { escolha, digitado } = digitacao
  const primeiro = editaveis.find((item) =>
    golsNaTela(item, rascunhos.get(item.jogo.id)).includes(null),
  )

  return (
    <header className={estilos.destaque}>
      <div className={estilos.lados}>
        <div>
          <h1 tabIndex={-1}>
            {primeiro ? `${faltamPalpites(faltam)} para fechar a rodada` : tituloSemVazios(props)}
          </h1>
          {primeiro ? <p>{fechaPrimeiro(primeiro.jogo, agora)}</p> : <SemVazios {...props} />}
          <LinkBotao variante="contorno" to="/palpites">
            Ver a rodada completa
          </LinkBotao>
        </div>
        {linhas.length > 0 && (
          <div className={estilos.cartao}>
            {linhas.map((item) => {
              const { id } = item.jogo
              return (
                <LinhaDePalpite
                  key={id}
                  item={item}
                  rascunho={rascunhos.get(id)}
                  agora={agora}
                  comDia
                  escolhido={escolha?.jogoId === id ? escolha.lado : null}
                  virou={digitado?.jogoId === id ? digitado.lado : null}
                  aoEscolher={(lado) => digitacao.escolher(id, lado)}
                  aoDigitar={(lado, valor) => digitacao.digitar(item, lado, valor)}
                  aoApagar={(lado) => digitacao.apagar(item, lado)}
                />
              )
            })}
            <p>Digite os gols. O cursor passa sozinho para o próximo.</p>
          </div>
        )}
      </div>
    </header>
  )
}

/** "Bahia x São Paulo fecha primeiro: hoje, às 18:30, daqui a 1h18." */
function fechaPrimeiro(jogo: Jogo, agora: number): string {
  const prazo = jogo.prazo_palpite ?? jogo.inicio
  if (!prazo) return `${confronto(jogo)} ainda não tem data.`
  const falta = Date.parse(prazo) - agora
  const hoje = chaveDoDia(prazo) === chaveDoDia(new Date(agora))
  const espera = hoje && falta > 0 ? `, daqui a ${duracao(falta)}` : ''
  const dia = nomeDoDia(prazo).toLowerCase()
  return `${confronto(jogo)} fecha primeiro: ${dia}, às ${hora(prazo)}${espera}.`
}
