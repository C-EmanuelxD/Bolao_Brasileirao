import { useId, useState } from 'react'
import { Botao } from '../../shared/components/Botao'
import { Icone } from '../../shared/components/Icone'
import { quando } from '../../shared/datas'
import { dinheiro } from '../../shared/dinheiro'
import type { Usuario } from '../../shared/types/acesso'
import type { Pagamento } from '../pagamentos/tipos'
import estilos from './ItemParticipante.module.css'

export type AcaoDoItem = 'pagamento' | 'editar' | 'senha' | 'perfil' | 'participa' | 'acesso'

interface Props {
  pessoa: Usuario
  souEu: boolean
  /** Ausente para quem não paga inscrição ou se a consulta falhou. */
  pagamento?: Pagamento
  aoEscolher: (acao: AcaoDoItem, pessoa: Usuario) => void
}

export function ItemParticipante({ pessoa, souEu, pagamento, aoEscolher }: Props) {
  const id = useId()
  const [aberto, setAberto] = useState(false)
  const admin = pessoa.perfil === 'admin'
  const soOrganiza = pessoa.participa === false

  const pago = pagamento?.situacao === 'pago'
  const avisou = pagamento?.situacao === 'aguardando'
  // De quem falta pagar, o e-mail ajuda a conferir sem abrir.
  const emailNoAlto = pagamento !== undefined && !pago

  const acoes: [AcaoDoItem, string, boolean][] = [
    ['pagamento', 'Voltar para pendente', pago],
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
      <div className={estilos.alto}>
        <button
          type="button"
          className={estilos.abrir}
          aria-expanded={aberto}
          aria-controls={id}
          onClick={() => setAberto(!aberto)}
        >
          {pago && (
            <span className={estilos.pago}>
              <Icone nome="certo" />
              <span className="so-leitor">Pago: </span>
            </span>
          )}
          <span className={estilos.nome}>
            {pessoa.nome}
            {souEu && ' (você)'}
            {admin && <small>, administrador</small>}
            {soOrganiza && <small>, só organiza</small>}
            {avisou && <span className={estilos.avisou}>Avisou que pagou</span>}
            {pagamento?.situacao === 'nao_encontrado' && (
              <span className={estilos.recusado}>Pagamento não encontrado</span>
            )}
            {emailNoAlto && <small className={estilos.email}>{pessoa.email}</small>}
          </span>
          <Icone nome={aberto ? 'recolher' : 'abrir'} />
        </button>
        {pagamento?.pode_confirmar && !avisou && (
          <button
            type="button"
            className={estilos.confirmar}
            aria-label={`Confirmar pagamento: ${pessoa.nome}`}
            onClick={() => aoEscolher('pagamento', pessoa)}
          >
            Confirmar
          </button>
        )}
      </div>
      {avisou && pagamento.pode_confirmar && (
        <div className={estilos.conferir}>
          <Botao
            aria-label={`Conferir e confirmar: ${pessoa.nome}`}
            onClick={() => aoEscolher('pagamento', pessoa)}
          >
            Conferir e confirmar
          </Botao>
        </div>
      )}
      <div id={id} className={estilos.detalhes} hidden={!aberto}>
        {!emailNoAlto && <p>{pessoa.email}</p>}
        <p>Conta criada {quando(pessoa.criado_em)}</p>
        {pago && pagamento.pago_em && (
          <p>
            {pagamento.valor_centavos !== null && `${dinheiro(pagamento.valor_centavos)}, `}
            confirmado {quando(pagamento.pago_em)}
          </p>
        )}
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
