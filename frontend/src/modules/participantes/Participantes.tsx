import { useRef, useState } from 'react'
import { lerErro } from '../../services/api'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { Pessoa } from '../../shared/components/Painel'
import { Recado, type DadosDoRecado } from '../../shared/components/Recado'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import type { Usuario } from '../../shared/types/acesso'
import { useSessao } from '../auth/sessao'
import { useMudarParticipante, useParticipantes } from './consultas'
import { ItemParticipante, type AcaoDoItem } from './ItemParticipante'
import { ListaConvites } from './ListaConvites'
import { PainelConvidar } from './PainelConvidar'
import { PainelEditar } from './PainelEditar'
import { PainelLinkSenha } from './PainelLinkSenha'
import estilos from './Participantes.module.css'

type PainelAberto =
  | { tipo: 'convidar' }
  | { tipo: Exclude<AcaoDoItem, 'acesso'>; pessoa: Usuario }
  | null

const porNome = (a: Usuario, b: Usuario) => a.nome.localeCompare(b.nome, 'pt-BR') || a.id - b.id

export function Participantes() {
  useTitulo('Participantes')
  const { usuario: eu } = useSessao()
  const participantes = useParticipantes()
  const mudarAcesso = useMudarParticipante()
  const [painel, setPainel] = useState<PainelAberto>(null)
  const [recado, setRecado] = useState<DadosDoRecado | null>(null)
  const tituloDaLista = useRef<HTMLHeadingElement>(null)

  const pessoas = participantes.data?.toSorted(porNome)
  const ativos = pessoas?.filter((pessoa) => pessoa.ativo) ?? []
  // Quem só organiza não conta como participante.
  const total = ativos.filter((pessoa) => pessoa.participa !== false).length
  const desativados = pessoas?.filter((pessoa) => !pessoa.ativo) ?? []

  const fechar = () => setPainel(null)

  function concluir(texto: string) {
    fechar()
    setRecado({ texto })
  }

  function definirAcesso(pessoa: Usuario, ativo: boolean, desfazendo = false) {
    if (mudarAcesso.isPending) return
    setRecado(null)
    mudarAcesso.mutate(
      { id: pessoa.id, mudancas: { ativo } },
      {
        onSuccess: () => {
          setRecado({
            texto: `Acesso ${ativo ? 'reativado' : 'desativado'}: ${pessoa.nome}`,
            desfazer: desfazendo ? undefined : () => definirAcesso(pessoa, !ativo, true),
          })
          // A pessoa muda de lista, e o botão que tinha o foco some.
          tituloDaLista.current?.focus({ preventScroll: true })
        },
        onError: (erro) => setRecado({ texto: lerErro(erro).mensagem }),
      },
    )
  }

  function escolher(acao: AcaoDoItem, pessoa: Usuario) {
    if (acao === 'acesso') definirAcesso(pessoa, !pessoa.ativo)
    else setPainel({ tipo: acao, pessoa })
  }

  const listar = (lista: Usuario[]) => (
    <ul className={estilos.lista}>
      {lista.map((pessoa) => (
        <ItemParticipante
          key={pessoa.id}
          pessoa={pessoa}
          souEu={pessoa.id === eu?.id}
          aoEscolher={escolher}
        />
      ))}
    </ul>
  )

  return (
    <>
      <Topo
        titulo="Participantes"
        tom="administracao"
        voltarPara="/mais"
        acao={
          <button
            type="button"
            className={estilos.convidar}
            onClick={() => setPainel({ tipo: 'convidar' })}
          >
            Convidar
          </button>
        }
      />
      <Conteudo>
        <div className={estilos.colunas}>
          <div>
            {pessoas ? (
              <>
                <p className={estilos.total}>
                  {total === 1 ? '1 participante' : `${total} participantes`}
                </p>
                <h2 ref={tituloDaLista} tabIndex={-1}>
                  Ativos ({ativos.length})
                </h2>
                {listar(ativos)}
                {desativados.length > 0 && (
                  <>
                    <h2>Desativados ({desativados.length})</h2>
                    <p className={estilos.nota}>Não conseguem entrar. O histórico continua.</p>
                    {listar(desativados)}
                  </>
                )}
              </>
            ) : (
              <Carregamento consulta={participantes} texto="Carregando os participantes…" />
            )}
          </div>
          <div>
            <section className={estilos.convidarAoLado}>
              <h2>Convidar</h2>
              <Botao onClick={() => setPainel({ tipo: 'convidar' })}>Criar link de convite</Botao>
            </section>
            <ListaConvites aoCancelar={() => setRecado({ texto: 'Convite cancelado.' })} />
          </div>
        </div>
      </Conteudo>
      <Recado recado={recado} />

      {painel?.tipo === 'convidar' && <PainelConvidar aoFechar={fechar} />}
      {painel?.tipo === 'editar' && (
        <PainelEditar
          pessoa={painel.pessoa}
          aoFechar={fechar}
          aoSalvar={(salva) => concluir(`Dados salvos: ${salva.nome}`)}
        />
      )}
      {painel?.tipo === 'senha' && <PainelLinkSenha pessoa={painel.pessoa} aoFechar={fechar} />}
      {painel?.tipo === 'perfil' && (
        <MudarPerfil pessoa={painel.pessoa} aoFechar={fechar} aoSalvar={concluir} />
      )}
      {painel?.tipo === 'participa' && (
        <MudarParticipacao pessoa={painel.pessoa} aoFechar={fechar} aoSalvar={concluir} />
      )}
    </>
  )
}

interface PropsMudanca {
  pessoa: Usuario
  aoFechar: () => void
  aoSalvar: (recado: string) => void
}

function MudarPerfil({ pessoa, aoFechar, aoSalvar }: PropsMudanca) {
  const mudar = useMudarParticipante()
  const tornar = pessoa.perfil !== 'admin'
  return (
    <Confirmacao
      titulo={tornar ? 'Tornar administrador?' : 'Remover administrador?'}
      botao={tornar ? 'Tornar administrador' : 'Remover administrador'}
      perigo={!tornar}
      acao={mudar}
      aoFechar={aoFechar}
      aoConfirmar={() =>
        mudar.mutate(
          { id: pessoa.id, mudancas: { perfil: tornar ? 'admin' : 'participante' } },
          {
            onSuccess: () =>
              aoSalvar(
                tornar
                  ? `Agora é administrador: ${pessoa.nome}`
                  : `Deixou de ser administrador: ${pessoa.nome}`,
              ),
          },
        )
      }
    >
      <Pessoa nome={pessoa.nome} email={pessoa.email} />
      <p>
        {tornar
          ? 'Esta pessoa poderá convidar, editar e desativar participantes, inclusive você.'
          : 'Esta pessoa continua no bolão, mas não poderá mais administrar.'}
      </p>
    </Confirmacao>
  )
}

function MudarParticipacao({ pessoa, aoFechar, aoSalvar }: PropsMudanca) {
  const mudar = useMudarParticipante()
  const voltar = pessoa.participa === false
  return (
    <Confirmacao
      titulo={voltar ? 'Voltar a participar?' : 'Só organizar?'}
      botao={voltar ? 'Voltar a participar' : 'Só organizar'}
      acao={mudar}
      aoFechar={aoFechar}
      aoConfirmar={() =>
        mudar.mutate(
          { id: pessoa.id, mudancas: { participa: voltar } },
          {
            onSuccess: () =>
              aoSalvar(voltar ? `Voltou a participar: ${pessoa.nome}` : `Só organiza: ${pessoa.nome}`),
          },
        )
      }
    >
      <Pessoa nome={pessoa.nome} email={pessoa.email} />
      <p>
        {voltar
          ? 'Esta pessoa volta a dar palpites e a aparecer no ranking.'
          : 'Esta pessoa continua administrando, mas não dá palpites nem aparece no ranking. Os palpites já feitos ficam guardados.'}
      </p>
    </Confirmacao>
  )
}
