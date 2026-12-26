import { useId, useState } from 'react'
import { Botao } from '../../shared/components/Botao'
import { Icone } from '../../shared/components/Icone'
import { quando } from '../../shared/datas'
import type { Usuario } from '../../shared/types/acesso'
import estilos from './ItemParticipante.module.css'

export type AcaoDoItem = 'editar' | 'senha' | 'perfil' | 'participa' | 'acesso'

interface Props {
  pessoa: Usuario
  souEu: boolean
  aoEscolher: (acao: AcaoDoItem, pessoa: Usuario) => void
}

export function ItemParticipante({ pessoa, souEu, aoEscolher }: Props) {
  const id = useId()
  const [aberto, setAberto] = useState(false)
  const admin = pessoa.perfil === 'admin'
  const soOrganiza = pessoa.participa === false

  const acoes: [AcaoDoItem, string, boolean][] = [
    ['editar', 'Editar', true],
    ['senha', 'Nova senha', pessoa.ativo],
    ['perfil', admin ? 'Remover administrador' : 'Tornar administrador', pessoa.ativo && !souEu],
    // Quem deixou de ser administrador ainda pode voltar a participar.
    [
      'participa',
      soOrganiza ? 'Voltar a participar' : 'Só organiza',
      pessoa.ativo && (soOrganiza || (admin && pessoa.participa === true)),
    ],
    ['acesso', pessoa.ativo ? 'Desativar acesso' : 'Reativar acesso', !souEu],
  ]

  return (
    <li className={estilos.item}>
      <button
        type="button"
        className={estilos.abrir}
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto(!aberto)}
      >
        <span className={estilos.nome}>
          {pessoa.nome}
          {souEu && ' (você)'}
          {admin && <small>, administrador</small>}
          {soOrganiza && <small>, só organiza</small>}
        </span>
        <Icone nome={aberto ? 'recolher' : 'abrir'} />
      </button>
      <div id={id} className={estilos.detalhes} hidden={!aberto}>
        <p>{pessoa.email}</p>
        <p>Conta criada {quando(pessoa.criado_em)}</p>
        <div className={estilos.acoes}>
          {acoes
            .filter(([, , pode]) => pode)
            .map(([acao, texto]) => (
              <Botao
                key={acao}
                variante="texto"
                aria-label={`${texto}: ${pessoa.nome}`}
                onClick={() => aoEscolher(acao, pessoa)}
              >
                {texto}
              </Botao>
            ))}
        </div>
      </div>
    </li>
  )
}
