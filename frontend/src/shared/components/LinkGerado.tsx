import { useRef, useState } from 'react'
import { Botao } from './Botao'
import { Campo } from './Campo'
import { BotoesDoPainel } from './Painel'

interface Props {
  link: string
  /** Mensagem que acompanha o link ao compartilhar. */
  mensagem: string
  aoFechar: () => void
}

export function LinkGerado({ link, mensagem, aoFechar }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const [recado, setRecado] = useState('')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link)
      setRecado('Link copiado.')
    } catch {
      // Sem HTTPS, o navegador não deixa o site copiar.
      caixa.current?.querySelector('input')?.select()
      setRecado('Não foi possível copiar. O link está selecionado: copie por ele.')
    }
  }

  async function compartilhar() {
    try {
      await navigator.share({ text: mensagem, url: link })
    } catch (erro) {
      const desistiu = erro instanceof DOMException && erro.name === 'AbortError'
      if (!desistiu) setRecado('Não foi possível compartilhar. Copie o link.')
    }
  }

  return (
    <div ref={caixa}>
      <Campo
        rotulo="Link"
        value={link}
        readOnly
        dica="Copie agora: ele não aparece de novo depois de fechar."
        onFocus={(evento) => evento.target.select()}
      />
      <p role="status" style={{ minHeight: 22, fontWeight: 700, color: 'var(--sucesso)' }}>
        {recado}
      </p>
      <BotoesDoPainel>
        <Botao onClick={() => void copiar()}>Copiar link</Botao>
        {'share' in navigator && (
          <Botao variante="contorno" onClick={() => void compartilhar()}>
            Compartilhar
          </Botao>
        )}
        <Botao variante="texto" onClick={aoFechar}>
          Fechar
        </Botao>
      </BotoesDoPainel>
    </div>
  )
}
