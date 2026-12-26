import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { lerErro } from '../../services/api'
import { AreaDeTexto } from '../../shared/components/AreaDeTexto'
import { Aviso } from '../../shared/components/Aviso'
import { Botao, LinkBotao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { quando } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { MOTIVO_MINIMO } from '../administracao/correcao'
import { useConferencia, useHomologar, useReabrir } from './consultas'
import { CampeaoAConfirmar, Item, ItemDaLista } from './ItensDaConferencia'
import estilos from './EncerrarBolao.module.css'
import { Podio } from './Podio'
import { podioEPremiados } from './textos'
import type { Conferencia } from './tipos'

const TITULO = 'Encerrar o bolão'

export function EncerrarBolao() {
  useTitulo(TITULO)
  const [campeaoId, setCampeaoId] = useState<number | null>(null)
  const consulta = useConferencia(campeaoId)
  const { data } = consulta
  const publicado = data?.homologado_em
  return (
    <>
      <Topo
        tom="administracao"
        titulo={TITULO}
        voltarPara="/admin"
        texto={
          publicado
            ? `Resultado publicado ${quando(publicado)}.`
            : 'Confira antes de divulgar o vencedor.'
        }
      />
      <Conteudo>
        {!data && <Carregamento consulta={consulta} texto="Conferindo o bolão…" />}
        {data && publicado && <JaPublicado dados={data} />}
        {data && !publicado && (
          <AConferir
            dados={data}
            conferindo={consulta.isFetching}
            falhou={consulta.isError}
            aoEscolherCampeao={setCampeaoId}
          />
        )}
      </Conteudo>
    </>
  )
}

interface Props {
  dados: Conferencia
  conferindo: boolean
  falhou: boolean
  aoEscolherCampeao: (id: number | null) => void
}

function AConferir({ dados, conferindo, falhou, aoEscolherCampeao }: Props) {
  const navegar = useNavigate()
  const homologar = useHomologar()
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const { campeao, codigo, bloqueios, avisos, exige_motivo: exigeMotivo } = dados
  const terminou = dados.jogos_concluidos > 0 && bloqueios.every(({ jogos }) => jogos.length === 0)
  const podio = podioEPremiados(dados.linhas)
  // Antes do primeiro jogo, todos empatam em zero.
  const temPontos = dados.linhas.some(({ total }) => total > 0)

  function publicar() {
    if (!campeao || !codigo || conferindo) return
    if (exigeMotivo && motivo.trim().length < MOTIVO_MINIMO) {
      setErro('Escreva o motivo.')
      document.getElementById('motivo-do-campeao')?.querySelector('textarea')?.focus()
      return
    }
    homologar.mutate(
      { campeao_id: campeao.id, codigo, ...(exigeMotivo && { motivo: motivo.trim() }) },
      { onSuccess: () => void navegar('/resultado') },
    )
  }

  return (
    <div className={estilos.colunas}>
      <section>
        <h2>Conferência</h2>
        <ul className={estilos.itens}>
          {bloqueios
            .filter(({ tipo }) => tipo !== 'campeao_indefinido')
            .map((item) => (
              <ItemDaLista key={item.tipo} item={item} impede />
            ))}
          {terminou && (
            <Item
              certo
              titulo={`${dados.jogos_concluidos} de ${dados.jogos_cadastrados} jogos concluídos`}
              texto="Nenhum jogo pendente"
            />
          )}
          <CampeaoAConfirmar dados={dados} terminou={terminou} aoEscolher={aoEscolherCampeao} />
          {avisos.map((item) => (
            <ItemDaLista key={item.tipo} item={item} />
          ))}
        </ul>
        {exigeMotivo && (
          <div id="motivo-do-campeao">
            <AreaDeTexto
              rotulo={`Por que o campeão não é ${dados.campeao_sugerido?.nome ?? 'o 1º da tabela'}?`}
              dica="O motivo fica registrado no histórico."
              maxLength={500}
              rows={2}
              value={motivo}
              erro={erro}
              onChange={(evento) => {
                setMotivo(evento.target.value)
                setErro('')
              }}
            />
          </div>
        )}
      </section>
      <section>
        {temPontos && (
          <>
            <h2>{dados.pode_homologar ? 'Pódio' : 'Pódio se acabasse hoje'}</h2>
            <Podio linhas={podio} />
          </>
        )}
        {homologar.isError && <Aviso tipo="erro">{lerErro(homologar.error).mensagem}</Aviso>}
        {falhou && !homologar.isError && (
          <Aviso tipo="erro">Não foi possível conferir de novo. Confira sua internet.</Aviso>
        )}
        <p className={estilos.consequencia}>
          {dados.pode_homologar
            ? 'O resultado aparece para todos no site. Depois disso, placares, regras e pagamentos não mudam mais, a não ser que você reabra.'
            : 'Dá para divulgar o vencedor quando não houver mais nada impedindo.'}
        </p>
        <div className={estilos.botoes}>
          {dados.pode_homologar && (
            <Botao
              onClick={publicar}
              ocupado={
                (homologar.isPending && 'Publicando…') || (conferindo && 'Conferindo de novo…')
              }
            >
              Homologar e divulgar
            </Botao>
          )}
          <LinkBotao to="/admin" variante="contorno">
            {dados.pode_homologar ? 'Ainda não' : 'Voltar ao painel'}
          </LinkBotao>
        </div>
      </section>
    </div>
  )
}

function JaPublicado({ dados }: { dados: Conferencia }) {
  const [reabrindo, setReabrindo] = useState(false)
  return (
    <div className={estilos.colunas}>
      <section>
        <h2>Pódio</h2>
        <Podio linhas={podioEPremiados(dados.linhas)} />
        <div className={estilos.botoes}>
          <LinkBotao to="/resultado">Ver o resultado final</LinkBotao>
        </div>
      </section>
      <section>
        <h2>Achou um erro?</h2>
        <p>
          Placares, regras e pagamentos estão travados. Para corrigir, reabra o resultado e publique
          de novo depois.
        </p>
        <div className={estilos.botoes}>
          <Botao variante="contorno" onClick={() => setReabrindo(true)}>
            Reabrir o resultado
          </Botao>
        </div>
      </section>
      {reabrindo && <Reabrir aoFechar={() => setReabrindo(false)} />}
    </div>
  )
}

function Reabrir({ aoFechar }: { aoFechar: () => void }) {
  const reabrir = useReabrir()
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')

  function confirmar() {
    if (reabrir.isPending) return
    if (motivo.trim().length < MOTIVO_MINIMO) {
      setErro('Escreva o motivo.')
      document.querySelector<HTMLElement>('dialog textarea')?.focus()
      return
    }
    // Com o resultado fora do ar, a tela volta sozinha para a conferência.
    reabrir.mutate(motivo.trim())
  }

  return (
    <Confirmacao
      titulo="Reabrir o resultado?"
      botao="Reabrir o resultado"
      perigo
      acao={reabrir}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <p>O vencedor sai do ar para todos até você publicar de novo.</p>
      <AreaDeTexto
        rotulo="Por que está reabrindo?"
        dica="O motivo fica registrado no histórico."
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
