import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Campo } from '../../shared/components/Campo'
import { dia, hora } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import type { Usuario } from '../../shared/types/acesso'
import { BotaoSair } from '../auth/BotaoSair'
import { useSessao } from '../auth/sessao'
import { Inscricao } from '../pagamentos/Inscricao'
import { useMeuCampeao } from '../palpites/consultas'
import { FormularioDados } from '../participantes/FormularioDados'
import { useSalvarMeusDados } from './consultas'
import estilos from './Conta.module.css'
import { PainelTrocarSenha } from './PainelTrocarSenha'

export function Conta() {
  useTitulo('Minha conta')
  const { usuario } = useSessao()
  return (
    <>
      <Topo titulo="Minha conta" voltarPara="/mais" />
      <Conteudo>{usuario && <Dados usuario={usuario} />}</Conteudo>
    </>
  )
}

function Dados({ usuario }: { usuario: Usuario }) {
  const salvar = useSalvarMeusDados()
  const [trocando, setTrocando] = useState(false)
  const [recado, setRecado] = useState('')
  const podeSalvar = usuario.perfil === 'admin'

  const resto = (
    <>
      {usuario.participa !== false && (
        <>
          <Campeao />
          <Inscricao />
        </>
      )}
      {recado && !salvar.isPending && !salvar.isError && <Aviso tipo="sucesso">{recado}</Aviso>}
      <div className={estilos.botoes}>
        {podeSalvar && (
          <Botao type="submit" ocupado={salvar.isPending && 'Salvando…'}>
            Salvar
          </Botao>
        )}
        <Botao variante="contorno" onClick={() => setTrocando(true)}>
          Trocar senha
        </Botao>
        <div className={estilos.sair}>
          <BotaoSair variante="contorno" />
        </div>
      </div>
    </>
  )

  return (
    <div className={estilos.conta}>
      {podeSalvar ? (
        <FormularioDados
          propria
          pessoa={usuario}
          salvar={salvar}
          aoSalvar={() => setRecado('Dados salvos.')}
          aoNadaMudar={() => setRecado('Nada mudou nos seus dados.')}
        >
          {resto}
        </FormularioDados>
      ) : (
        <>
          <Campo
            rotulo="Nome"
            value={usuario.nome}
            readOnly
            dica="É assim que você aparece no ranking."
          />
          <Campo rotulo="E-mail" type="email" value={usuario.email} readOnly />
          <p className={estilos.nota}>
            Para mudar o nome ou o e-mail, fale com quem organiza o bolão.
          </p>
          {resto}
        </>
      )}
      {trocando && (
        <PainelTrocarSenha
          email={usuario.email}
          aoFechar={() => setTrocando(false)}
          aoTrocar={() => {
            setTrocando(false)
            salvar.reset()
            setRecado('Senha alterada. Sua conta foi desconectada dos outros aparelhos.')
          }}
        />
      )}
    </div>
  )
}

/** Se a consulta falhar, a linha não aparece e o resto da conta continua. */
function Campeao() {
  const { data } = useMeuCampeao()
  if (!data) return null
  const { palpite, aberto, fecha_em } = data
  return (
    <Link to="/campeao" className={estilos.campeao}>
      <strong>Seu campeão: {palpite?.clube.nome ?? 'sem palpite'}</strong>
      {fecha_em && (
        <span>
          {aberto ? `Aberto até ${dia(fecha_em)}, às ${hora(fecha_em)}` : `Fechado em ${dia(fecha_em)}`}
        </span>
      )}
    </Link>
  )
}
