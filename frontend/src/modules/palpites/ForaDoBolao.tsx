import { LinkBotao } from '../../shared/components/Botao'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'

/** Para o administrador que só organiza. */
export function ForaDoBolao({ titulo }: { titulo: string }) {
  useTitulo(titulo)
  return (
    <>
      <Topo titulo={titulo} />
      <Conteudo>
        <div style={{ maxWidth: 480 }}>
          <p style={{ margin: '20px 0' }}>
            Sua conta só organiza o bolão, sem palpites nem lugar no ranking. Para participar, mude
            isso em Participantes.
          </p>
          <LinkBotao variante="contorno" to="/admin/participantes">
            Abrir Participantes
          </LinkBotao>
        </div>
      </Conteudo>
    </>
  )
}
