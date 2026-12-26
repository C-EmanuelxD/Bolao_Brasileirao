import type { QueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { lerErro } from '../../services/api'
import type { Clube } from '../jogos/tipos'
import { enviarCampeao, guardarCampeao, renovarPalpites } from './consultas'

const NOVA_TENTATIVA = 10_000

interface Guardado {
  clube: Clube
  versao: number
}

export interface SituacaoDoCampeao {
  /** Escolhido neste aparelho, ainda sem chegar ao servidor. */
  guardado: Guardado | null
  /** Por que o guardado não foi aceito. */
  recusa: string
}

const chave = (usuarioId: number) => `bolao:campeao:${usuarioId}`

export function lerCampeaoGuardado(usuarioId: number): Guardado | null {
  try {
    return JSON.parse(localStorage.getItem(chave(usuarioId)) ?? 'null') as Guardado | null
  } catch {
    return null
  }
}

function gravar(usuarioId: number, guardado: Guardado | null): void {
  try {
    if (guardado) localStorage.setItem(chave(usuarioId), JSON.stringify(guardado))
    else localStorage.removeItem(chave(usuarioId))
  } catch {
    // Sem armazenamento, fica só na memória.
  }
}

export const apagarCampeaoGuardado = (usuarioId: number) => gravar(usuarioId, null)

/** A falha é da conexão ou do servidor, e vale tentar de novo. */
export function ehPassageira(erro: unknown): boolean {
  const { status } = lerErro(erro)
  return status === undefined || status >= 500 || [401, 408, 429].includes(status)
}

/** Guarda o campeão escolhido sem conexão e o envia quando ela volta. */
export class EnvioDoCampeao {
  private readonly usuarioId: number
  private readonly consultas: QueryClient
  private readonly aoMudar: () => void
  private readonly ouvintes = new Set<() => void>()
  private situacao: SituacaoDoCampeao
  private espera: ReturnType<typeof setTimeout> | undefined
  private ligado = false
  private enviando = false

  constructor(usuarioId: number, consultas: QueryClient, aoMudar: () => void) {
    this.usuarioId = usuarioId
    this.consultas = consultas
    this.aoMudar = aoMudar
    this.situacao = { guardado: lerCampeaoGuardado(usuarioId), recusa: '' }
  }

  readonly assinar = (ouvinte: () => void) => {
    this.ouvintes.add(ouvinte)
    return () => {
      this.ouvintes.delete(ouvinte)
    }
  }

  readonly ler = () => this.situacao

  ligar(): void {
    this.ligado = true
    window.addEventListener('online', this.enviar)
    void this.enviar()
  }

  desligar(): void {
    this.ligado = false
    clearTimeout(this.espera)
    window.removeEventListener('online', this.enviar)
  }

  guardar(guardado: Guardado): void {
    this.mudar({ guardado, recusa: '' })
    this.espera = setTimeout(this.enviar, NOVA_TENTATIVA)
  }

  /** A pessoa escolheu de novo, com conexão, ou já leu a recusa. */
  readonly descartar = () => this.mudar({ guardado: null, recusa: '' })

  readonly enviar = async (): Promise<void> => {
    clearTimeout(this.espera)
    const { guardado } = this.situacao
    if (!this.ligado || this.enviando || !guardado) return
    this.enviando = true
    try {
      const resposta = await enviarCampeao({ clube_id: guardado.clube.id, versao: guardado.versao })
      // Trocado durante o envio: o próximo leva a escolha nova.
      if (this.situacao.guardado !== guardado) {
        const { guardado: novo } = this.situacao
        if (novo) this.guardar({ ...novo, versao: resposta.palpite?.versao ?? novo.versao })
        return
      }
      if (resposta.situacao === 'confirmado') {
        guardarCampeao(this.consultas, resposta.palpite)
        this.mudar({ guardado: null, recusa: '' })
        return
      }
      const motivo =
        resposta.situacao === 'conflito' && resposta.palpite
          ? `Vale ${resposta.palpite.clube.nome}, que você escolheu em outro aparelho.`
          : (resposta.mensagem ?? '')
      this.mudar({ guardado: null, recusa: `${guardado.clube.nome} não foi salvo. ${motivo}` })
      renovarPalpites(this.consultas)
    } catch (erro) {
      if (!this.ligado) return
      if (ehPassageira(erro)) this.espera = setTimeout(this.enviar, NOVA_TENTATIVA)
      else {
        const { mensagem } = lerErro(erro)
        this.mudar({ guardado: null, recusa: `${guardado.clube.nome} não foi salvo. ${mensagem}` })
      }
    } finally {
      this.enviando = false
    }
  }

  private mudar(situacao: SituacaoDoCampeao): void {
    clearTimeout(this.espera)
    this.situacao = situacao
    gravar(this.usuarioId, situacao.guardado)
    this.ouvintes.forEach((ouvinte) => ouvinte())
    this.aoMudar()
  }
}

export const useSituacaoDoCampeao = (envio: EnvioDoCampeao) =>
  useSyncExternalStore(envio.assinar, envio.ler)
