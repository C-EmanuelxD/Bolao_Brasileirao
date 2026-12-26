import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import { Abas } from './Abas'
import { AvisoPlacaresParados } from './AvisoPlacaresParados'
import { TabelaClassificacao } from './TabelaClassificacao'

export function Classificacao() {
  useTitulo('Classificação')
  return (
    <>
      <Topo titulo="Classificação">
        <Abas />
      </Topo>
      <Conteudo>
        <AvisoPlacaresParados />
        <TabelaClassificacao />
      </Conteudo>
    </>
  )
}
