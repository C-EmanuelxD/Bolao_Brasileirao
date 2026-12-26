import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { naoSalvo, useSituacaoDosEnvios } from '../palpites/envio'
import { useSessao } from './sessao'

export function BotaoSair({ variante }: { variante: 'texto' | 'contorno' }) {
  const { sair } = useSessao()
  const saida = useMutation({ mutationFn: sair })
  const pendentes = [...useSituacaoDosEnvios().rascunhos.values()].filter(naoSalvo).length
  const [confirmando, setConfirmando] = useState(false)

  return (
    <>
      {saida.isError && !confirmando && (
        <Aviso tipo="erro">{lerErro(saida.error).mensagem}</Aviso>
      )}
      <Botao
        variante={variante}
        onClick={() => (pendentes > 0 ? setConfirmando(true) : saida.mutate())}
        ocupado={saida.isPending && 'Saindo…'}
      >
        Sair
      </Botao>
      {confirmando && (
        <Confirmacao
          titulo="Sair sem salvar?"
          botao="Sair e perder"
          perigo
          acao={saida}
          aoConfirmar={() => saida.mutate()}
          aoFechar={() => setConfirmando(false)}
        >
          <p>
            {pendentes === 1
              ? '1 palpite ainda não foi salvo. Se você sair, ele será apagado deste aparelho.'
              : `${pendentes} palpites ainda não foram salvos. Se você sair, eles serão apagados deste aparelho.`}
          </p>
        </Confirmacao>
      )}
    </>
  )
}
