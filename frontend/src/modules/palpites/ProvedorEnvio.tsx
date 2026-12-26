import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { ContextoEnvio, EnvioDePalpites } from './envio'

/** Fica acima das telas: o envio continua mesmo se a pessoa sair de Palpites. */
export function ProvedorEnvio({ usuarioId, children }: { usuarioId: number; children: ReactNode }) {
  const consultas = useQueryClient()
  const [envio] = useState(() => new EnvioDePalpites(usuarioId, consultas))
  useEffect(() => {
    envio.ligar()
    return () => envio.desligar()
  }, [envio])
  return <ContextoEnvio value={envio}>{children}</ContextoEnvio>
}
