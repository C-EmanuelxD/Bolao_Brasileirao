import { useState } from 'react'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { quando } from '../../shared/datas'
import { useSessao } from '../auth/sessao'
import { useMeuCampeao } from '../palpites/consultas'
import { useRegras } from '../regras/consultas'
import { useClassificacao } from './consultas'
import { PainelZona } from './PainelZona'
import estilos from './TabelaClassificacao.module.css'
import type { LinhaClassificacao } from './tipos'
import { NOMES_DAS_ZONAS, ZONAS } from './zonas'

export function TabelaClassificacao() {
  const classificacao = useClassificacao()
  const { usuario } = useSessao()
  const campeao = useMeuCampeao(usuario?.participa !== false).data?.palpite?.clube
  const [corrigindo, setCorrigindo] = useState(false)
  const [recado, setRecado] = useState('')
  const linhas = classificacao.data

  if (!linhas) return <Carregamento consulta={classificacao} texto="Carregando a classificação…" />
  if (linhas.length === 0) return <p className={estilos.nota}>A classificação ainda não saiu.</p>
  const naTabela = campeao && linhas.some(({ clube }) => clube.id === campeao.id)
  return (
    <>
      <table className={estilos.tabela}>
        <thead>
          <tr>
            <th scope="col">Pos.</th>
            <th scope="col">Clube</th>
            <th scope="col">Pontos</th>
            <th scope="col">Jogos</th>
            <th scope="col">Vit.</th>
            <th scope="col">Saldo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr
              key={linha.clube.id}
              className={linha.clube.id === campeao?.id ? estilos.campeao : undefined}
            >
              <td>
                <Posicao linha={linha} />
              </td>
              <th scope="row">{linha.clube.nome}</th>
              <td className={estilos.pontos}>{linha.pontos}</td>
              <td>{linha.jogos}</td>
              <td>{linha.vitorias}</td>
              <td>{comSinal(linha.saldo_gols)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Legenda linhas={linhas} />
      {naTabela && <NotaDoCampeao clube={campeao.nome} />}
      <p className={estilos.nota}>Atualizada {quando(linhas[0].atualizado_em)}.</p>
      {usuario?.perfil === 'admin' && (
        <>
          <Botao
            variante="texto"
            onClick={() => {
              setRecado('')
              setCorrigindo(true)
            }}
          >
            Corrigir zona
          </Botao>
          {recado && <Aviso tipo="sucesso">{recado}</Aviso>}
        </>
      )}
      {corrigindo && (
        <PainelZona
          linhas={linhas}
          aoFechar={() => setCorrigindo(false)}
          aoSalvar={(texto) => {
            setCorrigindo(false)
            setRecado(texto)
          }}
        />
      )}
    </>
  )
}

function Posicao({ linha: { posicao, zona } }: { linha: LinhaClassificacao }) {
  const daLinha = zona && zona !== 'nenhuma' ? ZONAS[zona] : undefined
  return (
    <span className={estilos.posicao}>
      <span className={estilos.zona} style={{ background: daLinha?.cor }} />
      {posicao}
      {daLinha && <span className="so-leitor">, {daLinha.nome}</span>}
    </span>
  )
}

/** Sem zonas informadas pelo servidor, a legenda não aparece. */
function Legenda({ linhas }: { linhas: LinhaClassificacao[] }) {
  const usadas = NOMES_DAS_ZONAS.filter((nome) => linhas.some(({ zona }) => zona === nome))
  if (usadas.length === 0) return null
  return (
    <>
      <ul className={estilos.legenda}>
        {usadas.map((nome) => (
          <li key={nome}>
            <span className={estilos.zona} style={{ background: ZONAS[nome].cor }} />
            {ZONAS[nome].nome}
          </li>
        ))}
      </ul>
      <p className={estilos.nota}>
        As vagas podem mudar conforme os campeões da Copa do Brasil, da Libertadores e da
        Sul-Americana.
      </p>
    </>
  )
}

function NotaDoCampeao({ clube }: { clube: string }) {
  const bonus = useRegras().data?.bonus_campeao
  return (
    <p className={estilos.nota}>
      Em destaque, seu palpite de campeão: {clube}.
      {bonus ? ` Vale ${bonus} pontos se terminar em 1º.` : ''}
    </p>
  )
}

function comSinal(saldo: number): string {
  if (saldo > 0) return `+${saldo}`
  return saldo < 0 ? `−${-saldo}` : '0'
}
