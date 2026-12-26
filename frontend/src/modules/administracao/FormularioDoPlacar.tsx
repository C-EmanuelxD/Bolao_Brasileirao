import { useRef, useState, type FormEvent } from 'react'
import { lerErro } from '../../services/api'
import { AreaDeTexto } from '../../shared/components/AreaDeTexto'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { Confirmacao } from '../../shared/components/Confirmacao'
import type { DadosDoRecado } from '../../shared/components/Recado'
import { Selecao } from '../../shared/components/Selecao'
import type { JogoDetalhe } from '../jogos/tipos'
import { usePalpitesDoJogo } from '../palpites/consultas'
import {
  camposDe,
  descreverJogo,
  ESTADOS,
  lerCampos,
  MOTIVO_MINIMO,
  mudou,
  temData,
  temGols,
  type Campos,
} from './correcao'
import estilos from './CorrigirPlacar.module.css'
import { useCorrigirJogo, useDesfazerCorrecao, usePendencias } from './consultas'
import { EfeitoNoRanking } from './EfeitoNoRanking'
import type { EstadoDaCorrecao } from './tipos'

const MAXIMO_DE_GOLS = 99

interface Props {
  jogo: JogoDetalhe
  avisar: (recado: DadosDoRecado | null) => void
}

export function FormularioDoPlacar({ jogo, avisar }: Props) {
  // Até a pessoa mexer, a tela acompanha o jogo. Depois, um gol que chegue não troca o que ela digitou.
  const [mexidos, setMexidos] = useState<Campos | null>(null)
  const [motivo, setMotivo] = useState('')
  const [painel, setPainel] = useState<'revelar' | 'desfazer' | null>(null)
  const campoDoMotivo = useRef<HTMLTextAreaElement>(null)
  const corrigir = useCorrigirJogo(jogo.id)
  const pendencia = usePendencias().data?.find((p) => p.jogo.id === jogo.id)
  // Sem resposta, trata como não revelado: é melhor avisar a mais.
  const revelado = usePalpitesDoJogo(jogo.id).data?.revelado === true

  const campos = mexidos ?? camposDe(jogo)
  const { estado, gols, data } = campos
  const alterado = mudou(jogo, campos)
  const semData = estado === 'agendado' && !data
  const revela = temGols(estado) && !revelado

  function mexer(parte: Partial<Campos>) {
    avisar(null)
    corrigir.reset()
    setMexidos({ ...campos, ...parte })
  }

  function mudarEstado(novo: EstadoDaCorrecao) {
    const original = camposDe(jogo)
    // Ao adiar, a data antiga deixou de valer. Fica vazia até alguém informar a nova.
    const dataNova = novo === 'adiado' && jogo.estado !== 'adiado' ? '' : original.data
    mexer({ estado: novo, data: dataNova })
  }

  function mudarGols(time: 0 | 1, soma: number) {
    const novos: Campos['gols'] = [...gols]
    novos[time] = Math.min(MAXIMO_DE_GOLS, Math.max(0, novos[time] + soma))
    mexer({ gols: novos })
  }

  function salvar() {
    corrigir.mutate(
      { ...lerCampos(campos), motivo: motivo.trim() },
      {
        onSuccess: () => {
          setMexidos(null)
          setMotivo('')
          setPainel(null)
          avisar({
            texto: 'Jogo corrigido e ranking recalculado.',
            desfazer: () => setPainel('desfazer'),
          })
        },
      },
    )
  }

  let falta = ''
  if (!alterado) falta = 'Mude o placar ou a situação para confirmar.'
  else if (semData) falta = 'Informe a data do jogo para confirmar.'
  else if (motivo.trim().length < MOTIVO_MINIMO) falta = 'Escreva o motivo para confirmar.'

  function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (corrigir.isPending) return
    if (falta) {
      if (alterado && !semData) campoDoMotivo.current?.focus()
      return
    }
    avisar(null)
    if (revela) setPainel('revelar')
    else salvar()
  }

  let botao = `Marcar como ${ESTADOS[estado].toLowerCase()}`
  if (temGols(estado)) botao = `Confirmar ${gols.join(' x ')}`
  if (estado === 'agendado') botao = 'Confirmar a data'
  if (jogo.cancelamento_pendente) {
    if (estado === 'cancelado') botao = 'Confirmar o cancelamento'
    if (estado === 'agendado') botao = 'O jogo continua marcado'
  }

  return (
    <div className={estilos.colunas}>
      <form onSubmit={enviar} noValidate>
        {pendencia?.motivo === 'cancelamento_a_confirmar' && (
          <Aviso tipo="alerta">
            A fonte dos resultados diz que este jogo foi cancelado. Confirme abaixo ou escolha outra
            situação.
          </Aviso>
        )}
        {pendencia?.motivo === 'divergencia' && (
          <Aviso tipo="alerta">
            A fonte dos resultados diz outra coisa: {descreverJogo(pendencia.fonte)}. Vale o que
            está no bolão até você mudar.
          </Aviso>
        )}
        <Selecao
          rotulo="Situação do jogo"
          value={estado}
          onChange={(evento) => mudarEstado(evento.target.value as EstadoDaCorrecao)}
        >
          {Object.entries(ESTADOS).map(([valor, nome]) => (
            <option key={valor} value={valor}>
              {nome}
            </option>
          ))}
        </Selecao>
        {temGols(estado) && (
          <div className={estilos.placar}>
            <Gols nome={jogo.mandante.nome} gols={gols[0]} aoMudar={(soma) => mudarGols(0, soma)} />
            <Gols
              nome={jogo.visitante.nome}
              gols={gols[1]}
              aoMudar={(soma) => mudarGols(1, soma)}
            />
          </div>
        )}
        {temData(estado) && (
          <Campo
            rotulo={estado === 'adiado' ? 'Nova data' : 'Data do jogo'}
            type="datetime-local"
            value={data}
            onChange={(evento) => mexer({ data: evento.target.value })}
            dica={
              estado === 'adiado'
                ? 'Horário de Brasília. Deixe vazio se ainda não há data.'
                : 'Horário de Brasília.'
            }
          />
        )}
        <p className={estilos.atual}>No bolão: {descreverJogo(jogo)}</p>
        <Consequencia estado={estado} rodada={jogo.rodada} />
        <AreaDeTexto
          ref={campoDoMotivo}
          rotulo="Por que está mudando?"
          placeholder="Ex.: gol confirmado na súmula"
          dica="O motivo fica registrado no histórico."
          maxLength={500}
          rows={2}
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
        {/* No painel, o erro aparece dentro dele. */}
        {corrigir.isError && painel !== 'revelar' && (
          <Aviso tipo="erro">{lerErro(corrigir.error).mensagem}</Aviso>
        )}
        <div className={estilos.confirmar}>
          <Botao type="submit" ocupado={corrigir.isPending && 'Enviando…'}>
            {botao}
          </Botao>
        </div>
        <p className={estilos.falta} role="status">
          {falta}
        </p>
        {jogo.corrigido && (
          <section>
            <h2>Este jogo foi corrigido</h2>
            <p>Ele não acompanha mais a fonte dos resultados. Desfaça para voltar a acompanhar.</p>
            <div className={estilos.confirmar}>
              <Botao variante="contorno" onClick={() => setPainel('desfazer')}>
                Desfazer a correção
              </Botao>
            </div>
          </section>
        )}
      </form>
      <EfeitoNoRanking jogo={jogo} dados={alterado && !semData ? lerCampos(campos) : null} />

      {painel === 'revelar' && (
        <Confirmacao
          titulo="Mostrar os palpites de todos?"
          botao={botao}
          perigo
          acao={corrigir}
          aoConfirmar={salvar}
          aoFechar={() => setPainel(null)}
        >
          <p>
            Este jogo ainda não começou no bolão. Ao informar um placar, os palpites de todos
            aparecem, e isso não tem volta, nem desfazendo a correção.
          </p>
        </Confirmacao>
      )}
      {painel === 'desfazer' && (
        <Desfazer
          jogoId={jogo.id}
          aoFechar={() => setPainel(null)}
          aoDesfazer={() => {
            setPainel(null)
            setMexidos(null)
            avisar({ texto: 'Correção desfeita. O jogo volta a seguir a fonte dos resultados.' })
          }}
        />
      )}
    </div>
  )
}

interface PropsGols {
  nome: string
  gols: number
  aoMudar: (soma: number) => void
}

function Gols({ nome, gols, aoMudar }: PropsGols) {
  // aria-disabled no lugar de disabled: no zero, o botão não perde o foco.
  return (
    <div role="group" aria-label={`Gols de ${nome}`}>
      <strong>{nome}</strong>
      <div className={estilos.gols}>
        <button
          type="button"
          aria-label={`Tirar um gol de ${nome}`}
          aria-disabled={gols === 0}
          onClick={() => aoMudar(-1)}
        >
          −
        </button>
        <output>{gols}</output>
        <button type="button" aria-label={`Somar um gol a ${nome}`} onClick={() => aoMudar(1)}>
          +
        </button>
      </div>
    </div>
  )
}

const EM_JOGO =
  'Os pontos ficam provisórios. Até você desfazer, os próximos gols também são com você.'

function Consequencia({ estado, rodada }: { estado: EstadoDaCorrecao; rodada: number }) {
  const textos: Record<EstadoDaCorrecao, string> = {
    encerrado: 'Os pontos deste jogo passam a ser definitivos.',
    ao_vivo: EM_JOGO,
    intervalo: EM_JOGO,
    interrompido: 'Os pontos ficam provisórios. O palpite continua fechado.',
    agendado: 'Se mudar de dia, o palpite reabre até o novo horário.',
    adiado: `Se mudar de dia, o palpite reabre. O jogo continua valendo para a rodada ${rodada}.`,
    cancelado: 'Ninguém pontua neste jogo.',
  }
  return <p className={estilos.consequencia}>{textos[estado]}</p>
}

interface PropsDesfazer {
  jogoId: number
  aoFechar: () => void
  aoDesfazer: () => void
}

function Desfazer({ jogoId, aoFechar, aoDesfazer }: PropsDesfazer) {
  const desfazer = useDesfazerCorrecao(jogoId)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const campo = useRef<HTMLTextAreaElement>(null)

  function confirmar() {
    if (motivo.trim().length < MOTIVO_MINIMO) {
      setErro('Escreva o motivo.')
      campo.current?.focus()
      return
    }
    desfazer.mutate(motivo.trim(), { onSuccess: aoDesfazer })
  }

  return (
    <Confirmacao
      titulo="Desfazer a correção?"
      botao="Desfazer a correção"
      acao={desfazer}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <p>
        O jogo volta a seguir a fonte dos resultados, que é consultada em seguida. O placar pode
        mudar.
      </p>
      <AreaDeTexto
        ref={campo}
        rotulo="Por que está desfazendo?"
        maxLength={500}
        rows={2}
        value={motivo}
        erro={erro}
        onChange={(evento) => {
          setMotivo(evento.target.value)
          setErro('')
        }}
      />
    </Confirmacao>
  )
}
