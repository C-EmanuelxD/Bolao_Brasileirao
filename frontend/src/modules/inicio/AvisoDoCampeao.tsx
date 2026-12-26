import { LinkBotao } from '../../shared/components/Botao'
import { dia, hora } from '../../shared/datas'
import { useSituacaoDoCampeao } from '../palpites/campeaoGuardado'
import { useMeuCampeao } from '../palpites/consultas'
import { useEnvio } from '../palpites/envio'
import { contar } from '../ranking/textos'
import { useRegras } from '../regras/consultas'
import estilos from './Inicio.module.css'

/** Fica à vista até a pessoa escolher ou o prazo acabar: depois do primeiro jogo, não tem volta. */
export function AvisoDoCampeao() {
  const { data } = useMeuCampeao()
  const bonus = useRegras().data?.bonus_campeao
  const { guardado } = useSituacaoDoCampeao(useEnvio().campeao)
  if (!data?.aberto || data.palpite || guardado) return null

  const vale = bonus ? `Vale ${contar(bonus, 'ponto', 'pontos')} no fim do campeonato. ` : ''
  const prazo = data.fecha_em ? `, em ${dia(data.fecha_em)}, às ${hora(data.fecha_em)}` : ''
  return (
    <section className={estilos.campeao}>
      <div>
        <h2>Quem vai ser campeão?</h2>
        <p>
          {vale}Dá para escolher só até o primeiro jogo{prazo}.
        </p>
      </div>
      <LinkBotao to="/campeao" state={{ voltarPara: '/inicio' }}>
        Escolher o campeão
      </LinkBotao>
    </section>
  )
}
