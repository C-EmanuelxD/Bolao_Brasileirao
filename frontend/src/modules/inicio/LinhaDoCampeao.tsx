import { LinhaDeMenu } from '../../shared/components/LinhaDeMenu'
import { dia } from '../../shared/datas'
import { useClassificacao } from '../jogos/consultas'
import { useMeuCampeao } from '../palpites/consultas'
import { contar } from '../ranking/textos'
import { useRegras } from '../regras/consultas'

/** Enquanto dá para trocar, leva à escolha. Depois, mostra como o clube está no campeonato. */
export function LinhaDoCampeao() {
  const { data } = useMeuCampeao()
  const bonus = useRegras().data?.bonus_campeao
  const linha = useClassificacao().data?.find(({ clube }) => clube.id === data?.palpite?.clube.id)
  if (!data) return null

  const { aberto, fecha_em, palpite } = data
  const vale = bonus ? `Vale ${contar(bonus, 'ponto', 'pontos')} no fim.` : ''
  const prazo = fecha_em ? ` até ${dia(fecha_em)}` : ''
  // Enquanto dá para escolher, quem chama a atenção é o AvisoDoCampeao.
  if (!palpite) return null
  const titulo = `Seu campeão: ${palpite.clube.nome}`
  if (aberto) {
    return <LinhaDeMenu para="/campeao" titulo={titulo} texto={`Você pode trocar${prazo}.`} />
  }
  const lugar = linha && linha.jogos > 0 ? `Está em ${linha.posicao}º no Brasileirão. ` : ''
  return <LinhaDeMenu para="/classificacao" titulo={titulo} texto={lugar + vale} />
}
