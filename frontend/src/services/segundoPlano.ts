// O navegador pode enviar os palpites com o site fechado, quando a internet voltar (RNF20).
// Quem envia é o sw.js, que não lê o localStorage: recebe uma cópia pelo cache.
const CAIXA = 'bolao-pendentes'
const ENDERECO = '/pendentes'

export interface Pendentes {
  usuarioId: number
  palpites: { jogo_id: number; gols_mandante: number; gols_visitante: number; versao: number }[]
  campeao: { clube_id: number; versao: number } | null
}

interface ComEnvio extends ServiceWorkerRegistration {
  /** Só existe no Chrome e nos navegadores feitos a partir dele. */
  sync?: { register: (nome: string) => Promise<void> }
}

/** Se o navegador não permitir, nada muda: o envio acontece com o site aberto. */
export async function combinarEnvio(pendentes: Pendentes): Promise<void> {
  try {
    if (!('serviceWorker' in navigator) || !('caches' in window)) return
    const registro = (await navigator.serviceWorker.getRegistration()) as ComEnvio | undefined
    if (!registro?.sync) return
    const caixa = await caches.open(CAIXA)
    if (pendentes.palpites.length === 0 && !pendentes.campeao) {
      await caixa.delete(ENDERECO)
      return
    }
    await caixa.put(ENDERECO, Response.json(pendentes))
    await registro.sync.register('palpites')
  } catch {
    // Modo privado ou permissão negada.
  }
}
