import { useEffect, useState } from 'react'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { LayoutAcesso } from './LayoutAcesso'

interface Props {
  falhou: boolean
  tentarDeNovo: () => void
}

/** Tela exibida enquanto o site descobre se a pessoa já entrou. */
export function Abertura({ falhou, tentarDeNovo }: Props) {
  return (
    <LayoutAcesso titulo="Bolão do Brasileirão">
      {falhou ? (
        <>
          <Aviso tipo="erro">
            Não foi possível falar com o servidor. Confira sua internet e tente de novo.
          </Aviso>
          <div style={{ marginTop: 24 }}>
            <Botao onClick={tentarDeNovo}>Tentar de novo</Botao>
          </div>
        </>
      ) : (
        <Espera />
      )}
    </LayoutAcesso>
  )
}

function Espera() {
  const [demorando, setDemorando] = useState(false)
  useEffect(() => {
    const relogio = setTimeout(() => setDemorando(true), 4000)
    return () => clearTimeout(relogio)
  }, [])
  return (
    <p role="status" style={{ marginTop: 16 }}>
      {demorando ? 'O servidor está acordando. Pode levar cerca de 1 minuto.' : 'Carregando…'}
    </p>
  )
}
