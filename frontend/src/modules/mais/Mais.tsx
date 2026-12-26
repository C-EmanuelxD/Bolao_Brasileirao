import { LinhaDeMenu } from '../../shared/components/LinhaDeMenu'
import { dia } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { BotaoSair } from '../auth/BotaoSair'
import { useSessao } from '../auth/sessao'
import { useMeuCampeao } from '../palpites/consultas'
import estilos from './Mais.module.css'

export function Mais() {
  useTitulo('Mais')
  const { usuario } = useSessao()

  return (
    <>
      <Topo titulo="Mais" />
      <Conteudo>
        {usuario?.participa !== false && <LinhaDoCampeao />}
        <LinhaDeMenu para="/conta" titulo="Minha conta" texto="Nome e senha" />
        {usuario?.perfil === 'admin' && (
          <section>
            <h2 className={estilos.titulo}>Administração</h2>
            <p className={estilos.texto}>Só administradores veem esta parte.</p>
            <LinhaDeMenu
              para="/admin/participantes"
              titulo="Participantes"
              texto="Convites, acesso e nova senha"
            />
          </section>
        )}
        <div className={estilos.sair}>
          <BotaoSair variante="texto" />
        </div>
      </Conteudo>
    </>
  )
}

function LinhaDoCampeao() {
  const { data } = useMeuCampeao()
  let texto = 'Quem vai ficar com o título'
  if (data) {
    const prazo = data.fecha_em
      ? `, ${data.aberto ? 'aberto até' : 'fechado em'} ${dia(data.fecha_em)}`
      : ''
    texto = `${data.palpite?.clube.nome ?? 'Sem palpite'}${prazo}`
  }
  return <LinhaDeMenu para="/campeao" titulo="Palpite de campeão" texto={texto} />
}
