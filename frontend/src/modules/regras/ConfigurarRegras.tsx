import { useRef, useState, type FormEvent } from 'react'
import { lerErro } from '../../services/api'
import { Aviso } from '../../shared/components/Aviso'
import { Botao } from '../../shared/components/Botao'
import { Carregamento } from '../../shared/components/Carregamento'
import { Recado, type DadosDoRecado } from '../../shared/components/Recado'
import { dia } from '../../shared/datas'
import { useTitulo } from '../../shared/hooks/useTitulo'
import { Conteudo, Topo } from '../../shared/layout/Topo'
import type { Faixa } from '../palpites/tipos'
import { CampoDaRegra } from './CampoDaRegra'
import estilos from './ConfigurarRegras.module.css'
import { useRegras, useSalvarRegras } from './consultas'
import { FAIXAS } from './faixas'
import {
  camposDe,
  conferir,
  lerFaixas,
  lerRegras,
  paraSalvar,
  PREMIOS,
  somarPremios,
  sugerirPontos,
  type Campos,
  type CampoDeTexto,
} from './formulario'
import { PrazoDePagamento } from './PrazoDePagamento'
import { Simulacao } from './Simulacao'
import type { Regras } from './tipos'
import { ValorDaInscricao } from './ValorDaInscricao'

const TITULO = 'Regras do bolão'

export function ConfigurarRegras() {
  useTitulo(TITULO)
  const consulta = useRegras()
  const [recado, setRecado] = useState<DadosDoRecado | null>(null)
  const { data } = consulta
  return (
    <>
      <Topo tom="administracao" titulo={TITULO} voltarPara="/admin" texto={data && explicar(data)} />
      <Conteudo>
        {data ? (
          <Formulario regras={data} avisar={setRecado} />
        ) : (
          <Carregamento consulta={consulta} texto="Carregando as regras…" />
        )}
      </Conteudo>
      <Recado recado={recado} />
    </>
  )
}

function explicar({ travado, trava_em, inscricao_centavos }: Regras): string {
  if (travado && inscricao_centavos === null) {
    return 'O campeonato começou, e as regras não mudam mais. Falta definir o valor da inscrição.'
  }
  if (travado) {
    return 'O campeonato começou, e as regras não mudam mais. Só o prazo de pagamento ainda pode mudar.'
  }
  const data = trava_em ? ` ${dia(trava_em)}, quando começa o` : ' o'
  return `Dá para mudar até${data} primeiro jogo. Depois, tudo trava.`
}

interface Props {
  regras: Regras
  avisar: (recado: DadosDoRecado | null) => void
}

function Formulario({ regras, avisar }: Props) {
  // Só guarda o que a pessoa mexeu. O resto acompanha o servidor, se outro administrador mudar.
  const [ligadas, setLigadas] = useState<Partial<Campos['ligadas']>>({})
  const [textos, setTextos] = useState<Partial<Campos['textos']>>({})
  const [tentou, setTentou] = useState(false)
  const formulario = useRef<HTMLFormElement>(null)
  const salvar = useSalvarRegras()

  const salvos = camposDe(regras)
  const { travado } = regras
  const faltaInscricao = travado && regras.inscricao_centavos === null
  // Travadas, o que foi digitado e não foi salvo não vale mais.
  const campos: Campos = travado
    ? salvos
    : {
        ligadas: { ...salvos.ligadas, ...ligadas },
        textos: { ...salvos.textos, ...textos },
      }
  const erros = conferir(campos)
  const soma = somarPremios(campos)
  const valido = Object.keys(erros).length === 0 && soma === 100
  const mudou = !valido || JSON.stringify(lerRegras(campos)) !== JSON.stringify(paraSalvar(regras))
  const faixasValidas = !erros.faixas && FAIXAS.every(({ faixa }) => !erros[faixa])

  function escrever(nome: CampoDeTexto, valor: string) {
    avisar(null)
    setTextos((atuais) => ({ ...atuais, [nome]: valor }))
  }

  function ligar(nome: Faixa | 'bonus_campeao', ligada: boolean) {
    avisar(null)
    setLigadas((atuais) => ({ ...atuais, [nome]: ligada }))
    if (ligada && !campos.textos[nome]) {
      escrever(nome, nome === 'bonus_campeao' ? '50' : sugerirPontos(campos, nome))
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (salvar.isPending) return
    if (!valido) {
      setTentou(true)
      const primeiro = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      const alvo = primeiro ?? formulario.current?.querySelector<HTMLElement>('[data-soma]')
      alvo?.focus()
      return
    }
    if (!mudou) {
      avisar({ texto: 'Nada mudou. As regras já são estas.' })
      return
    }
    const antes = paraSalvar(regras)
    avisar(null)
    salvar.mutate(lerRegras(campos), {
      onSuccess: () => {
        setLigadas({})
        setTextos({})
        setTentou(false)
        avisar({
          texto: 'Regras salvas. Já valem para todos.',
          desfazer: () => {
            avisar(null)
            salvar.mutate(antes, {
              onSuccess: () => avisar({ texto: 'As regras voltaram a ser as de antes.' }),
            })
          },
        })
      },
    })
  }

  const campo = (nome: CampoDeTexto) => ({
    valor: campos.textos[nome],
    erro: erros[nome],
    aoEscrever: (valor: string) => escrever(nome, valor),
    travado,
  })

  return (
    <div className={estilos.colunas}>
      <form ref={formulario} onSubmit={enviar} noValidate className={estilos.formulario}>
        <section>
          <h2>Pontos</h2>
          <p className={estilos.nota}>Cada palpite recebe só a maior pontuação que se aplicar.</p>
          {FAIXAS.map(({ faixa, nome, resumo }) => (
            <CampoDaRegra
              key={faixa}
              {...campo(faixa)}
              nome={nome}
              nota={resumo}
              rotulo={`Pontos de ${nome}`}
              ligada={campos.ligadas[faixa]}
              aoLigar={(ligada) => ligar(faixa, ligada)}
            />
          ))}
          <CampoDaRegra
            {...campo('bonus_campeao')}
            nome="Campeão brasileiro"
            nota="Somado no fim do campeonato"
            rotulo="Pontos de Campeão brasileiro"
            ligada={campos.ligadas.bonus_campeao}
            aoLigar={(ligada) => ligar('bonus_campeao', ligada)}
          />
          {erros.faixas && <Aviso tipo="erro">{erros.faixas}</Aviso>}
        </section>
        {!travado && (
          <Simulacao
            className={estilos.simulacao}
            faixas={faixasValidas ? lerFaixas(campos) : null}
          />
        )}
        <section className={estilos.dinheiro}>
          <h2>Inscrição e prêmios</h2>
          {!faltaInscricao && (
            <CampoDaRegra
              {...campo('inscricao')}
              nome="Inscrição"
              nota={travado ? undefined : 'Deixe vazio enquanto não decidir'}
              unidade="reais"
              decimal
            />
          )}
          {PREMIOS.map((nome, i) => (
            <CampoDaRegra key={nome} {...campo(nome)} nome={`${i + 1}º lugar`} unidade="%" />
          ))}
          <CampoDaRegra
            {...campo('taxa')}
            nome="Taxa do administrador"
            nota="Descontada antes de dividir os prêmios"
            unidade="%"
          />
          {!travado && (
            <>
              <p
                className={soma === 100 ? estilos.certa : estilos.errada}
                role="status"
                tabIndex={-1}
                data-soma
              >
                {soma === 100
                  ? 'Os prêmios somam 100%.'
                  : `Os prêmios somam ${soma}%. Ajuste para somar 100%.`}
              </p>
              {salvar.isError && <Aviso tipo="erro">{lerErro(salvar.error).mensagem}</Aviso>}
              {tentou && !valido && (
                <Aviso tipo="erro">Corrija o que está em vermelho para salvar.</Aviso>
              )}
              <div className={estilos.salvar}>
                <Botao type="submit" ocupado={salvar.isPending && 'Salvando…'}>
                  Salvar regras
                </Botao>
              </div>
            </>
          )}
        </section>
      </form>
      {faltaInscricao && (
        <ValorDaInscricao
          regras={regras}
          aoSalvar={() => avisar({ texto: 'Valor da inscrição definido. Já vale para todos.' })}
        />
      )}
      <PrazoDePagamento
        regras={regras}
        aoSalvar={() => avisar({ texto: 'Prazo de pagamento salvo.' })}
      />
    </div>
  )
}
