import { useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { BotoesDoPainel, Painel } from '../../shared/components/Painel'
import { Selecao } from '../../shared/components/Selecao'
import { useCorrigirZona } from './consultas'
import type { LinhaClassificacao, Zona } from './tipos'
import { NOMES_DAS_ZONAS, ZONAS } from './zonas'

// Volta a valer a zona que vem junto com a tabela.
const DA_FONTE = 'fonte'

interface Props {
  linhas: LinhaClassificacao[]
  aoFechar: () => void
  aoSalvar: (recado: string) => void
}

/** Só do administrador. As vagas mudam com os campeões das copas, e a fonte pode errar. */
export function PainelZona({ linhas, aoFechar, aoSalvar }: Props) {
  const corrigir = useCorrigirZona()
  const [clubeId, setClubeId] = useState<number | null>(null)
  const [zona, setZona] = useState<Zona | typeof DA_FONTE>(DA_FONTE)
  const linha = linhas.find(({ clube }) => clube.id === clubeId)

  function escolherClube(id: number) {
    const escolhida = linhas.find(({ clube }) => clube.id === id)
    setClubeId(escolhida ? id : null)
    setZona(escolhida?.zona_corrigida && escolhida.zona ? escolhida.zona : DA_FONTE)
    corrigir.reset()
  }

  function salvar() {
    if (!linha) return
    corrigir.mutate(
      { clubeId: linha.clube.id, zona: zona === DA_FONTE ? null : zona },
      { onSuccess: () => aoSalvar(`Zona salva: ${linha.clube.nome}`) },
    )
  }

  return (
    <Painel titulo="Corrigir zona" aoFechar={aoFechar} ocupado={corrigir.isPending}>
      <p>Muda só a cor e o nome na classificação. Não altera os pontos do bolão.</p>
      <Selecao
        rotulo="Clube"
        value={clubeId ?? ''}
        onChange={(evento) => escolherClube(Number(evento.target.value))}
      >
        <option value="">Escolha um clube</option>
        {linhas.map(({ clube, posicao }) => (
          <option key={clube.id} value={clube.id}>
            {posicao}º {clube.nome}
          </option>
        ))}
      </Selecao>
      {linha && (
        <Selecao
          rotulo="Zona"
          value={zona}
          onChange={(evento) => setZona(evento.target.value as typeof zona)}
        >
          <option value={DA_FONTE}>A que vem com a tabela</option>
          {NOMES_DAS_ZONAS.map((nome) => (
            <option key={nome} value={nome}>
              {ZONAS[nome].nome}
            </option>
          ))}
          <option value="nenhuma">Nenhuma</option>
        </Selecao>
      )}
      {corrigir.isError && <Aviso tipo="erro">{lerErro(corrigir.error).mensagem}</Aviso>}
      <BotoesDoPainel>
        {linha && (
          <Botao ocupado={corrigir.isPending && 'Salvando…'} onClick={salvar}>
            Salvar zona
          </Botao>
        )}
        <Botao variante="contorno" onClick={() => !corrigir.isPending && aoFechar()}>
          Voltar
        </Botao>
      </BotoesDoPainel>
    </Painel>
  )
}
