import { useEffect, useRef, useState } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Confirmacao } from '../../shared/components/Confirmacao'
import { Pessoa } from '../../shared/components/Painel'
import { Recado, type DadosDoRecado } from '../../shared/components/Recado'
import { useTelaLarga } from '../../shared/hooks/useTelaLarga'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import type { Usuario } from '../../shared/types/acesso'
import { useSessao } from '../auth/sessao'
import { useMudarPagamento, usePagamentos } from '../pagamentos/consultas'
import { PainelPagamento } from '../pagamentos/PainelPagamento'
import { ResumoPagamentos } from '../pagamentos/ResumoPagamentos'
import type { Pagamento } from '../pagamentos/tipos'
import { useMudarParticipante, useParticipantes } from './consultas'
import { ItemParticipante, type AcaoDoItem } from './ItemParticipante'
import { ListaConvites } from './ListaConvites'
import { PainelConvidar } from './PainelConvidar'
import { PainelEditar } from './PainelEditar'
import { PainelLinkSenha } from './PainelLinkSenha'
import estilos from './Participantes.module.css'

type PainelAberto =
  | { tipo: 'convidar' }
  | { tipo: Exclude<AcaoDoItem, 'acesso' | 'pagamento'>; pessoa: Usuario }
  // Como estava ao abrir: se mudar por trás, o botão não troca de sentido na hora do toque.
  | { tipo: 'pagamento'; pessoa: Usuario; pagamento: Pagamento }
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

  const pagamentos = usePagamentos()
  const mudarPagamento = useMudarPagamento()
  const telaLarga = useTelaLarga()
  const irParaLista = useRef(false)

  const pessoas = pagamentos.isPending ? undefined : participantes.data?.toSorted(porNome)
  const porPessoa = new Map(pagamentos.data?.pessoas.map((p) => [p.usuario_id, p]))
  const situacao = (pessoa: Usuario) => porPessoa.get(pessoa.id)?.situacao
  const ativos = pessoas?.filter((pessoa) => pessoa.ativo) ?? []
  const desativados = pessoas?.filter((pessoa) => !pessoa.ativo) ?? []
  // Quem só organiza não paga inscrição.
  const participam = ativos.filter((pessoa) => pessoa.participa !== false)
  const soOrganizam = ativos.filter((pessoa) => pessoa.participa === false)
  const pagos = participam.filter((pessoa) => situacao(pessoa) === 'pago')
  // Quem avisou que pagou vem primeiro: espera uma resposta.
  const pendentes = participam
    .filter((pessoa) => situacao(pessoa) !== 'pago')
    .toSorted(
      (a, b) => Number(situacao(b) === 'aguardando') - Number(situacao(a) === 'aguardando'),
    )

  const fechar = () => setPainel(null)

  // Depois de confirmar, a pessoa muda de lista, e o botão que tinha o foco some.
  useEffect(() => {
    if (painel || !irParaLista.current) return
    irParaLista.current = false
    tituloDaLista.current?.focus({ preventScroll: true })
  }, [painel])

  function desfazerPagamento({ id, nome }: Usuario) {
    if (mudarPagamento.isPending) return
    setRecado(null)
    mudarPagamento.mutate(
      { id, acao: 'desfazer' },
      {
        onSuccess: () => {
          setRecado({ texto: `Pagamento pendente: ${nome}` })
          tituloDaLista.current?.focus({ preventScroll: true })
        },
        onError: (erro) => setRecado({ texto: lerErro(erro).mensagem }),
      },
    )
  }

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
    if (acao === 'acesso') {
      definirAcesso(pessoa, !pessoa.ativo)
    } else if (acao === 'pagamento') {
      const pagamento = porPessoa.get(pessoa.id)
      if (pagamento) setPainel({ tipo: acao, pessoa, pagamento })
    } else {
      setPainel({ tipo: acao, pessoa })
    }
  }

  const listar = (lista: Usuario[]) => (
    <ul className={estilos.lista}>
      {lista.map((pessoa) => (
        <ItemParticipante
          key={pessoa.id}
          pessoa={pessoa}
          souEu={pessoa.id === eu?.id}
          pagamento={porPessoa.get(pessoa.id)}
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
        voltarPara="/admin"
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
                {pagamentos.data ? (
                  <>
                    {!telaLarga && <ResumoPagamentos dados={pagamentos.data} />}
                    <h2 ref={tituloDaLista} tabIndex={-1}>
                      {pendentes.length > 0
                        ? `Pendentes (${pendentes.length})`
                        : 'Nenhum pendente'}
                    </h2>
                    {pendentes.length === 0 && pagos.length > 0 && (
                      <p className={estilos.nota}>Todos pagaram a inscrição.</p>
                    )}
                    {listar(pendentes)}
                    {pagos.length > 0 && (
                      <>
                        <h2>Pagos ({pagos.length})</h2>
                        {listar(pagos)}
                      </>
                    )}
                    {soOrganizam.length > 0 && (
                      <>
                        <h2>Só organizam ({soOrganizam.length})</h2>
                        {listar(soOrganizam)}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <Aviso tipo="alerta">
                      Não deu para carregar os pagamentos. O resto da tela funciona.
                    </Aviso>
                    <h2 ref={tituloDaLista} tabIndex={-1}>
                      Ativos ({ativos.length})
                    </h2>
                    {listar(ativos)}
                  </>
                )}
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
            {telaLarga && pagamentos.data && <ResumoPagamentos dados={pagamentos.data} />}
            <section className={estilos.convidarAoLado}>
              <h2>Convidar</h2>
              <Botao onClick={() => setPainel({ tipo: 'convidar' })}>Criar link de convite</Botao>
            </section>
            <ListaConvites aoCancelar={() => setRecado({ texto: 'Convite cancelado.' })} />
          </div>
        </div>
      </Conteudo>
      <Recado recado={recado} />

      {painel?.tipo === 'pagamento' && (
        <PainelPagamento
          pessoa={painel.pessoa}
          pagamento={painel.pagamento}
          valor={pagamentos.data?.inscricao_centavos ?? null}
          aoFechar={fechar}
          aoSalvar={(texto, acao) => {
            irParaLista.current = true
            fechar()
            const { pessoa } = painel
            setRecado({
              texto,
              desfazer: acao === 'confirmar' ? () => desfazerPagamento(pessoa) : undefined,
            })
          }}
        />
      )}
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
