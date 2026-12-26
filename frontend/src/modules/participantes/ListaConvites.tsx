import { useState } from 'react'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { dia, hora } from '../../shared/datas'
import { useCancelarConvite, useConvites } from './consultas'
import estilos from './Participantes.module.css'
import type { Convite } from './tipos'

const nomeDoConvite = (convite: Convite) => convite.email ?? 'Link para o grupo'

export function ListaConvites({ aoCancelar }: { aoCancelar: () => void }) {
  const convites = useConvites()
  const cancelar = useCancelarConvite()
  const [escolhido, setEscolhido] = useState<Convite | null>(null)
  const abertos = convites.data?.filter((convite) => convite.situacao === 'valido')

  function fechar() {
    setEscolhido(null)
    cancelar.reset()
  }

  return (
    <section>
      <h2>Convites abertos</h2>
      {!abertos && <Carregamento consulta={convites} texto="Carregando os convites…" />}
      {abertos?.length === 0 && <p className={estilos.nota}>Nenhum convite aberto.</p>}
      <ul className={estilos.lista}>
        {abertos?.map((convite) => (
          <li key={convite.id} className={estilos.convite}>
            <div>
              <strong>{nomeDoConvite(convite)}</strong>
              <span>
                {!convite.email && `${convite.usos} de ${convite.limite_usos} usados. `}
                Vale até {dia(convite.expira_em)}, às {hora(convite.expira_em)}
              </span>
            </div>
            <Botao
              variante="texto"
              aria-label={`Cancelar convite: ${nomeDoConvite(convite)}`}
              onClick={() => setEscolhido(convite)}
            >
              Cancelar
            </Botao>
          </li>
        ))}
      </ul>
      {escolhido && (
        <Confirmacao
          titulo="Cancelar o convite?"
          botao="Cancelar convite"
          perigo
          acao={cancelar}
          aoFechar={fechar}
          aoConfirmar={() =>
            cancelar.mutate(escolhido.id, {
              onSuccess: () => {
                fechar()
                aoCancelar()
              },
            })
          }
        >
          <p style={{ overflowWrap: 'anywhere' }}>
            <strong>{nomeDoConvite(escolhido)}</strong>
          </p>
          <p>O link para de funcionar e não dá para desfazer. Quem já entrou continua no bolão.</p>
        </Confirmacao>
      )}
    </section>
  )
}
