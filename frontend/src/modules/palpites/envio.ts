import type { QueryClient } from '@tanstack/react-query'
import { createContext, useContext, useSyncExternalStore } from 'react'
import { lerErro } from '../../services/api'
import { hora } from '../../shared/datas'
import { combinarEnvio } from '../../services/segundoPlano'
import type { Jogo } from '../jogos/tipos'
import { EnvioDoCampeao } from './campeaoGuardado'
import { enviarPalpites, guardarPalpite, renovarPalpites } from './consultas'
import { apagar, guardar, lerGuardados, type Placar } from './guardados'
import type { Palpite, ResultadoDoPalpite } from './tipos'

const PAUSA = 800
const NOVA_TENTATIVA = 10_000

export type Gols = readonly [number | null, number | null]

export type EstadoDoRascunho =
  'incompleto' | 'aguardando' | 'salvando' | 'recusado' | 'invalido' | 'conflito'

/** O que a pessoa digitou e o servidor ainda não confirmou. */
export interface Rascunho {
  jogoId: number
  rodada: number
  confronto: string
  gols: Gols
  estado: EstadoDoRascunho
  /** A última tentativa não chegou ao servidor. */
  falhou: boolean
  mensagem?: string
  noServidor: Palpite | null
  semResposta: Placar[]
}

export interface SituacaoDosEnvios {
  rascunhos: ReadonlyMap<number, Rascunho>
  enviando: boolean
  /** Último resultado, para o leitor de tela. */
  anuncio: string
  /** Aparece na tela depois que palpites com falha são salvos. */
  recuperados: string
}

export const placarDe = (palpite: Palpite | null): Gols =>
  palpite ? [palpite.gols_mandante, palpite.gols_visitante] : [null, null]

const completo = (gols: Gols): gols is Placar => gols[0] !== null && gols[1] !== null
const iguais = (a: Gols, b: Gols) => a[0] === b[0] && a[1] === b[1]

/** Ainda não está no servidor e se perderia se os dados do aparelho fossem apagados. */
export const naoSalvo = ({ gols, estado }: Rascunho): boolean =>
  completo(gols) && ['aguardando', 'salvando', 'conflito'].includes(estado)

/** Salva os palpites sozinho: um envio por vez, com nova tentativa quando a conexão falha. */
export class EnvioDePalpites {
  readonly campeao: EnvioDoCampeao
  private readonly usuarioId: number
  private readonly consultas: QueryClient
  private readonly ouvintes = new Set<() => void>()
  private situacao: SituacaoDosEnvios = {
    rascunhos: new Map(),
    enviando: false,
    anuncio: '',
    recuperados: '',
  }
  private espera: ReturnType<typeof setTimeout> | undefined
  private ligado = false

  constructor(usuarioId: number, consultas: QueryClient) {
    this.usuarioId = usuarioId
    this.consultas = consultas
    this.campeao = new EnvioDoCampeao(usuarioId, consultas, () => this.combinar())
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
    const rascunhos = new Map(this.situacao.rascunhos)
    for (const item of lerGuardados(this.usuarioId)) {
      if (!rascunhos.has(item.jogoId)) {
        rascunhos.set(item.jogoId, { ...item, estado: 'aguardando', falhou: false })
      }
    }
    this.publicar({ rascunhos })
    window.addEventListener('online', this.enviar)
    document.addEventListener('visibilitychange', this.aoEsconder)
    void this.enviar()
    this.campeao.ligar()
  }

  desligar(): void {
    this.ligado = false
    this.campeao.desligar()
    clearTimeout(this.espera)
    window.removeEventListener('online', this.enviar)
    document.removeEventListener('visibilitychange', this.aoEsconder)
  }

  mudar(jogo: Jogo, gols: Gols, palpite: Palpite | null): void {
    const anterior = this.situacao.rascunhos.get(jogo.id)
    const noServidor = anterior ? anterior.noServidor : palpite
    const enviando = anterior?.estado === 'salvando' || (anterior?.semResposta.length ?? 0) > 0
    // Voltou ao que já está salvo: não há o que enviar.
    if (!enviando && iguais(gols, placarDe(noServidor))) {
      if (anterior?.estado === 'conflito') this.descartar(jogo.id)
      else this.remover(jogo.id)
      return
    }
    let estado: EstadoDoRascunho = completo(gols) ? 'aguardando' : 'incompleto'
    if (anterior?.estado === 'conflito') estado = 'conflito'
    this.trocar({
      jogoId: jogo.id,
      rodada: jogo.rodada,
      confronto: `${jogo.mandante.nome} x ${jogo.visitante.nome}`,
      gols,
      estado,
      falhou: anterior?.falhou ?? false,
      noServidor,
      semResposta: anterior?.semResposta ?? [],
    })
    this.agendar(PAUSA)
  }

  /** Resolve o palpite que foi mudado em outro aparelho. */
  escolher(jogoId: number, qual: 'este' | 'outro'): void {
    const rascunho = this.situacao.rascunhos.get(jogoId)
    if (!rascunho) return
    if (qual === 'outro') {
      this.descartar(jogoId)
      return
    }
    this.trocar({ ...rascunho, estado: completo(rascunho.gols) ? 'aguardando' : 'incompleto' })
    void this.enviar()
  }

  /** Volta a mostrar o que está no servidor. */
  descartar(jogoId: number): void {
    const rascunho = this.situacao.rascunhos.get(jogoId)
    if (!rascunho) return
    guardarPalpite(this.consultas, jogoId, rascunho.noServidor)
    this.remover(jogoId)
  }

  readonly enviar = async (): Promise<void> => {
    clearTimeout(this.espera)
    if (!this.ligado || this.situacao.enviando) return
    const lote = [...this.situacao.rascunhos.values()].filter((r) => r.estado === 'aguardando')
    if (lote.length === 0) return

    const enviados = new Map<number, Placar>()
    const rascunhos = new Map(this.situacao.rascunhos)
    for (const rascunho of lote) {
      if (!completo(rascunho.gols)) continue
      const { gols } = rascunho
      enviados.set(rascunho.jogoId, gols)
      const novo: Rascunho = {
        ...rascunho,
        estado: 'salvando',
        semResposta: [...rascunho.semResposta.filter((outro) => !iguais(outro, gols)), gols],
      }
      rascunhos.set(novo.jogoId, novo)
      this.persistir(novo)
    }
    this.publicar({ rascunhos, enviando: true })

    let proxima: number | null = 0
    try {
      const resultados = await enviarPalpites(
        lote.flatMap(({ jogoId, noServidor }) => {
          const gols = enviados.get(jogoId)
          return gols
            ? [
                {
                  jogo_id: jogoId,
                  gols_mandante: gols[0],
                  gols_visitante: gols[1],
                  versao: noServidor?.versao ?? 0,
                },
              ]
            : []
        }),
      )
      if (!this.ligado) return
      this.receber(resultados, enviados, lote)
    } catch (erro) {
      if (!this.ligado) return
      proxima = this.falhar(erro, enviados)
    } finally {
      this.publicar({ enviando: false })
    }
    this.combinar()
    const faltam = [...this.situacao.rascunhos.values()].some((r) => r.estado === 'aguardando')
    if (faltam && proxima !== null) this.agendar(proxima)
  }

  private receber(
    resultados: ResultadoDoPalpite[],
    enviados: Map<number, Placar>,
    lote: Rascunho[],
  ): void {
    const antes = new Map(lote.map((rascunho) => [rascunho.jogoId, rascunho]))
    const salvos: string[] = []
    let recuperados = 0
    let recusados = 0

    for (const { jogo_id: id, situacao, mensagem, palpite } of resultados) {
      const atual = this.situacao.rascunhos.get(id)
      const enviado = enviados.get(id)
      if (!atual || !enviado) continue
      const mudouDepois = !iguais(atual.gols, enviado)
      const base: Rascunho = { ...atual, noServidor: palpite, semResposta: [], falhou: false }

      if (situacao === 'confirmado') {
        guardarPalpite(this.consultas, id, palpite)
        salvos.push(`${atual.confronto}, ${enviado[0]} a ${enviado[1]}`)
        if (atual.falhou) recuperados += 1
        if (mudouDepois) {
          this.trocar({ ...base, estado: completo(atual.gols) ? 'aguardando' : 'incompleto' })
        } else {
          this.remover(id)
        }
      } else if (situacao === 'conflito') {
        // Um envio anterior deste aparelho pode ter sido gravado sem a resposta chegar.
        const foiEste = antes
          .get(id)
          ?.semResposta.some((placar) => iguais(placar, placarDe(palpite)))
        this.trocar({ ...base, estado: foiEste ? 'aguardando' : 'conflito' })
      } else {
        guardarPalpite(this.consultas, id, palpite)
        this.trocar({ ...base, estado: situacao, mensagem: mensagem ?? undefined })
        if (situacao === 'recusado') recusados += 1
      }
    }
    if (recusados > 0) renovarPalpites(this.consultas)
    if (salvos.length > 0) this.publicar({ anuncio: `Palpite salvo: ${salvos.join('; ')}.` })
    if (recuperados > 0) {
      const texto = recuperados === 1 ? '1 palpite salvo' : `${recuperados} palpites salvos`
      this.publicar({ recuperados: `${texto} às ${hora(new Date().toISOString())}.` })
    }
  }

  /** Devolve em quanto tempo tentar de novo, ou null se não adianta. */
  private falhar(erro: unknown, enviados: Map<number, Placar>): number | null {
    const { status, mensagem } = lerErro(erro)
    // 401: a sessão acabou. O palpite fica guardado até a pessoa entrar de novo.
    const temporario = status === undefined || status >= 500 || [401, 408, 429].includes(status)
    for (const id of enviados.keys()) {
      const atual = this.situacao.rascunhos.get(id)
      if (!atual) continue
      if (temporario) {
        const estado = atual.estado === 'salvando' ? 'aguardando' : atual.estado
        this.trocar({ ...atual, estado, falhou: true })
      } else {
        this.trocar({ ...atual, estado: 'invalido', mensagem, semResposta: [] })
      }
    }
    this.publicar({ recuperados: '' })
    return temporario ? NOVA_TENTATIVA : null
  }

  // Ao trocar de aplicativo ou fechar a aba, não dá para esperar a pausa.
  private readonly aoEsconder = () => {
    if (document.visibilityState === 'hidden') void this.enviar()
  }

  /** Deixa o navegador saber o que falta enviar, para o caso de o site ser fechado. */
  private combinar(): void {
    const campeao = this.campeao.ler().guardado
    void combinarEnvio({
      usuarioId: this.usuarioId,
      palpites: lerGuardados(this.usuarioId).map(({ jogoId, gols, noServidor }) => ({
        jogo_id: jogoId,
        gols_mandante: gols[0],
        gols_visitante: gols[1],
        versao: noServidor?.versao ?? 0,
      })),
      campeao: campeao && { clube_id: campeao.clube.id, versao: campeao.versao },
    })
  }

  private agendar(tempo: number): void {
    clearTimeout(this.espera)
    this.espera = setTimeout(() => void this.enviar(), tempo)
  }

  private trocar(rascunho: Rascunho): void {
    this.persistir(rascunho)
    this.publicar({
      rascunhos: new Map(this.situacao.rascunhos).set(rascunho.jogoId, rascunho),
    })
  }

  private remover(jogoId: number): void {
    apagar(this.usuarioId, jogoId)
    const rascunhos = new Map(this.situacao.rascunhos)
    rascunhos.delete(jogoId)
    this.publicar({ rascunhos })
  }

  private persistir(rascunho: Rascunho): void {
    const { jogoId, rodada, confronto, gols, noServidor, semResposta } = rascunho
    if (naoSalvo(rascunho) && completo(gols)) {
      guardar(this.usuarioId, { jogoId, rodada, confronto, gols, noServidor, semResposta })
    } else {
      apagar(this.usuarioId, jogoId)
    }
  }

  private publicar(mudancas: Partial<SituacaoDosEnvios>): void {
    this.situacao = { ...this.situacao, ...mudancas }
    this.ouvintes.forEach((ouvinte) => ouvinte())
  }
}

export const ContextoEnvio = createContext<EnvioDePalpites | null>(null)

export function useEnvio(): EnvioDePalpites {
  const envio = useContext(ContextoEnvio)
  if (!envio) throw new Error('useEnvio precisa estar dentro de ProvedorEnvio')
  return envio
}

export function useSituacaoDosEnvios(): SituacaoDosEnvios {
  const envio = useEnvio()
  return useSyncExternalStore(envio.assinar, envio.ler)
}
