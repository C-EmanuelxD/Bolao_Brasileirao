from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime
from threading import Lock
from typing import NamedTuple

from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.modules.auth.models import Usuario
from app.modules.auth.schemas import Leitor
from app.modules.bolao import service as bolao_service
from app.modules.bolao.pontuacao import Faixa, Placar
from app.modules.homologacao import repository as homologacao_repository
from app.modules.homologacao import trava
from app.modules.homologacao.models import ResultadoLinha
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Jogo
from app.modules.jogos.schemas import PreviaEntrada
from app.modules.pagamentos import repository as pagamentos_repository
from app.modules.pagamentos.premios import dividir, premiar
from app.modules.palpites import repository as palpites_repository
from app.modules.palpites.schemas import PessoaSaida
from app.modules.ranking import repository
from app.modules.ranking.calculo import (
    JogoCalculo,
    Linha,
    SituacaoPontos,
    Soma,
    Tabela,
    avaliar,
    classificar,
    somar_palpites,
)
from app.modules.ranking.schemas import (
    Andamento,
    DetalheDaRodada,
    JogoPontuado,
    LinhaDaPrevia,
    LinhaSaida,
    PessoaNoRanking,
    PlacarSaida,
    PreviaSaida,
    RankingSaida,
    RodadaDaPessoa,
    Visao,
)


@dataclass(frozen=True)
class Dados:
    """Tudo o que o cálculo usa, lido do banco de uma vez."""

    faixas: Mapping[Faixa, int | None]
    bonus: int
    nomes: Mapping[int, str]
    jogos: Mapping[int, JogoCalculo]
    # Quem escolheu o campeão: o líder da tabela, até a homologação confirmar.
    acertaram_campeao: frozenset[int]
    # Quem pagou e quanto.
    pagos: Mapping[int, int]
    premios: tuple[int, int, int]
    # O resultado publicado, que substitui a conta no ranking geral.
    homologado_em: datetime | None = None
    finais: tuple[ResultadoLinha, ...] = ()

    @property
    def terminou(self) -> bool:
        concluidos = (SituacaoPontos.DEFINITIVO, SituacaoPontos.SEM_PONTOS)
        return bool(self.jogos) and all(
            j.situacao in concluidos for j in self.jogos.values()
        )

    @property
    def maior_faixa(self) -> int:
        return max((p for p in self.faixas.values() if p), default=0)


def _carregar(sessao: Session) -> Dados:
    resultado = homologacao_repository.obter(sessao)
    if resultado is None:
        return _ler(sessao, repository.lider_do_campeonato(sessao))
    finais = homologacao_repository.linhas(sessao)
    return replace(
        _ler(sessao, resultado.campeao_id),
        # Quem entrou ou saiu depois não muda a lista publicada.
        nomes={linha.usuario_id: nome for linha, nome in finais},
        homologado_em=resultado.homologado_em,
        finais=tuple(linha for linha, _ in finais),
    )


def _ler(sessao: Session, campeao_id: int | None) -> Dados:
    regras = bolao_service.obter(sessao)
    pagos = pagamentos_repository.valores_pagos(sessao)
    return Dados(
        faixas=regras.faixas,
        bonus=regras.bonus_campeao or 0,
        nomes=repository.nomes_dos_participantes(sessao),
        jogos=repository.jogos(sessao),
        acertaram_campeao=repository.quem_escolheu(sessao, campeao_id)
        if campeao_id
        else frozenset(),
        pagos=pagos,
        premios=dividir(sum(pagos.values()), regras.taxa, regras.rateio).premios,
    )


class _UltimaSoma:
    """Guarda a última soma dos palpites, a única parte pesada da conta.

    Um gol faz todas as telas pedirem o ranking juntas: uma soma, e as outras
    esperam por ela. A chave tem tudo de que a soma depende e é lida do banco a
    cada pedido, então um resultado antigo nunca é devolvido.
    """

    def __init__(self) -> None:
        self._trava = Lock()
        self._chave: tuple | None = None
        self._tabela: Tabela = {}

    def obter(self, sessao: Session, dados: Dados) -> Tabela:
        # A versão vem antes dos palpites: se um deles mudar entre as duas
        # leituras, o próximo pedido vê outra versão e soma de novo.
        versao = repository.versao_dos_palpites(sessao)
        chave = (dict(dados.faixas), dados.jogos, versao)
        with self._trava:
            if chave != self._chave:
                palpites = repository.palpites(sessao, _com_pontos(dados))
                self._tabela = somar_palpites(dados.faixas, dados.jogos, palpites)
                self._chave = chave
            return self._tabela

    def esquecer(self) -> None:
        with self._trava:
            self._chave = None


ultima_soma = _UltimaSoma()


def _com_pontos(dados: Dados) -> set[int]:
    return {j.id for j in dados.jogos.values() if j.placar is not None}


def _ordenar(
    dados: Dados, tabela: Tabela, rodada: int | None = None, definitivo: bool = False
) -> list[Linha]:
    somas = {}
    for usuario_id, rodadas in tabela.items():
        if rodada is None:
            somas[usuario_id] = total = Soma.vazia()
            for soma in rodadas.values():
                total.somar(soma)
        elif rodada in rodadas:
            somas[usuario_id] = rodadas[rodada]
    # O bônus fica a disputar até o último jogo. Depois é provisório, até a
    # homologação confirmar o campeão, então não entra na visão definitiva.
    vale_bonus = rodada is None and not definitivo and dados.terminou
    return classificar(
        dados.nomes,
        somas,
        acertaram_campeao=dados.acertaram_campeao if vale_bonus else frozenset(),
        bonus=dados.bonus,
        so_definitivos=definitivo,
    )


def _linhas(
    dados: Dados, tabela: Tabela, rodada: int | None, visao: Visao
) -> list[LinhaSaida]:
    if dados.homologado_em and rodada is None:
        return [_linha_final(dados, linha) for linha in dados.finais]
    definitivas = _ordenar(dados, tabela, rodada, definitivo=True)
    posicoes = {linha.usuario_id: linha.posicao for linha in definitivas}
    linhas = (
        definitivas if visao is Visao.DEFINITIVO else _ordenar(dados, tabela, rodada)
    )
    # Antes do primeiro ponto, todos empatam em zero: não há o que estimar.
    estima = rodada is None and visao is Visao.AGORA and _com_pontos(dados)
    premios = premiar(linhas, dados.pagos, dados.premios) if estima else {}
    return [
        LinhaSaida(
            posicao=linha.posicao,
            posicao_definitiva=posicoes[linha.usuario_id],
            pessoa=_pessoa(dados, linha.usuario_id),
            definitivos=linha.definitivos,
            provisorios=linha.provisorios,
            bonus_campeao=linha.bonus_campeao,
            total=linha.total,
            exatos=linha.exatos,
            certos=linha.certos,
            premio_centavos=premios.get(linha.usuario_id),
        )
        for linha in linhas
    ]


def _linha_final(dados: Dados, linha: ResultadoLinha) -> LinhaSaida:
    return LinhaSaida(
        posicao=linha.posicao,
        posicao_definitiva=linha.posicao,
        pessoa=_pessoa(dados, linha.usuario_id),
        definitivos=linha.pontos,
        provisorios=0,
        bonus_campeao=linha.bonus_campeao,
        total=linha.pontos + linha.bonus_campeao,
        exatos=linha.exatos,
        certos=linha.certos,
        premio_centavos=linha.premio_centavos,
    )


def _pessoa(dados: Dados, usuario_id: int) -> PessoaSaida:
    return PessoaSaida(id=usuario_id, nome=dados.nomes[usuario_id])


def _andamento(jogos: Iterable[JogoCalculo]) -> Andamento:
    situacoes = [j.situacao for j in jogos]
    em_andamento = situacoes.count(SituacaoPontos.PROVISORIO)
    por_comecar = situacoes.count(SituacaoPontos.A_DISPUTAR)
    return Andamento(
        total=len(situacoes),
        concluidos=len(situacoes) - em_andamento - por_comecar,
        em_andamento=em_andamento,
        por_comecar=por_comecar,
        parcial=em_andamento + por_comecar > 0,
    )


def _provisorio(dados: Dados, andamento: Andamento) -> bool:
    if dados.homologado_em:
        return False
    return andamento.em_andamento > 0 or dados.terminou


class Apuracao(NamedTuple):
    # Na ordem do ranking.
    linhas: list[Linha]
    # Quanto cada pessoa recebe.
    recebem: Mapping[int, int]
    nomes: Mapping[int, str]
    acertaram_campeao: frozenset[int]
    pagantes: frozenset[int]
    # Prêmios que ninguém pode receber.
    sem_dono_centavos: int


def apurar(sessao: Session, campeao_id: int | None) -> Apuracao:
    """O resultado final, se o campeão for este clube. Não olha o que foi publicado."""
    dados = _ler(sessao, campeao_id)
    linhas = _ordenar(dados, ultima_soma.obter(sessao, dados))
    recebem = premiar(linhas, dados.pagos, dados.premios)
    return Apuracao(
        linhas=linhas,
        recebem=recebem,
        nomes=dados.nomes,
        acertaram_campeao=dados.acertaram_campeao & dados.nomes.keys(),
        pagantes=frozenset(dados.pagos),
        sem_dono_centavos=sum(dados.premios) - sum(recebem.values()),
    )


# Leituras


def ranking(
    sessao: Session, rodada: int | None, visao: Visao, agora: datetime
) -> RankingSaida:
    dados = _carregar(sessao)
    jogos = [j for j in dados.jogos.values() if rodada in (None, j.rodada)]
    if rodada is not None and not jogos:
        raise ErroApi(404, "Rodada não encontrada")
    andamento = _andamento(jogos)
    if visao is Visao.DEFINITIVO:
        provisorio = False
    elif rodada is None:
        provisorio = _provisorio(dados, andamento)
    else:
        provisorio = andamento.em_andamento > 0
    return RankingSaida(
        agora=agora,
        rodada=rodada,
        visao=visao,
        andamento=andamento,
        provisorio=provisorio,
        maximo_a_somar=andamento.por_comecar * dados.maior_faixa,
        bonus_a_disputar=0 if rodada or dados.terminou else dados.bonus,
        homologado_em=dados.homologado_em,
        linhas=_linhas(dados, ultima_soma.obter(sessao, dados), rodada, visao),
    )


def pessoa(sessao: Session, usuario_id: int, agora: datetime) -> PessoaNoRanking:
    dados = _carregar(sessao)
    _exigir_no_ranking(dados, usuario_id)
    tabela = ultima_soma.obter(sessao, dados)
    linhas = _linhas(dados, tabela, None, Visao.AGORA)
    return PessoaNoRanking(
        agora=agora,
        provisorio=_provisorio(dados, _andamento(dados.jogos.values())),
        geral=next(linha for linha in linhas if linha.pessoa.id == usuario_id),
        rodadas=[
            _rodada_da_pessoa(dados, tabela, usuario_id, rodada)
            for rodada in sorted({j.rodada for j in dados.jogos.values()})
        ],
    )


def _exigir_no_ranking(dados: Dados, usuario_id: int) -> None:
    if usuario_id not in dados.nomes:
        raise ErroApi(404, "Participante não encontrado")


def _rodada_da_pessoa(
    dados: Dados, tabela: Tabela, usuario_id: int, rodada: int
) -> RodadaDaPessoa:
    soma = tabela.get(usuario_id, {}).get(rodada) or Soma.vazia()
    andamento = _andamento(j for j in dados.jogos.values() if j.rodada == rodada)
    return RodadaDaPessoa(
        rodada=rodada,
        andamento=andamento,
        definitivos=soma.definitiva.pontos,
        provisorios=soma.provisoria.pontos,
        total=soma.definitiva.pontos + soma.provisoria.pontos,
        exatos=soma.definitiva.exatos + soma.provisoria.exatos,
        certos=soma.definitiva.certos + soma.provisoria.certos,
        maximo_a_somar=andamento.por_comecar * dados.maior_faixa,
    )


def rodada_da_pessoa(
    sessao: Session,
    quem_pede: Usuario | Leitor,
    usuario_id: int,
    rodada: int,
    agora: datetime,
) -> DetalheDaRodada:
    dados = _carregar(sessao)
    _exigir_no_ranking(dados, usuario_id)
    jogos = jogos_repository.listar_jogos(sessao, rodada)
    if not jogos:
        raise ErroApi(404, "Rodada não encontrada")
    palpites = palpites_repository.palpites_da_pessoa(
        sessao, usuario_id, (j.id for j in jogos)
    )
    pontuados = []
    for jogo in jogos:
        # RN04: vale para todos, inclusive para o administrador.
        oculto = usuario_id != quem_pede.id and jogo.comecou_em is None
        palpite = None if oculto else palpites.get(jogo.id)
        placar = palpite and Placar(palpite.gols_mandante, palpite.gols_visitante)
        avaliacao = avaliar(dados.faixas, dados.jogos[jogo.id], placar)
        pontuados.append(
            JogoPontuado(
                jogo=jogos_service.jogo_saida(jogo, agora),
                palpite=placar and PlacarSaida(**_gols(placar)),
                oculto=oculto,
                situacao=avaliacao.situacao,
                faixa=avaliacao.faixa,
                pontos=avaliacao.pontos,
            )
        )
    tabela = ultima_soma.obter(sessao, dados)
    return DetalheDaRodada(
        agora=agora,
        pessoa=_pessoa(dados, usuario_id),
        resumo=_rodada_da_pessoa(dados, tabela, usuario_id, rodada),
        jogos=pontuados,
    )


def _gols(placar: Placar) -> dict[str, int]:
    return {"gols_mandante": placar.mandante, "gols_visitante": placar.visitante}


# Prévia da correção


def prever_correcao(
    sessao: Session, jogo_id: int, entrada: PreviaEntrada, agora: datetime
) -> PreviaSaida:
    """Aplica a correção de verdade, só na memória, e compara os dois rankings."""
    trava.exigir_aberto(sessao)
    jogo = sessao.get(Jogo, jogo_id)
    if jogo is None:
        raise ErroApi(404, "Jogo não encontrado")
    dados = _carregar(sessao)
    palpites = repository.palpites(sessao, _com_pontos(dados) | {jogo_id})
    try:
        with sessao.no_autoflush:
            jogos_service.aplicar_correcao(jogo, entrada, agora)
            corrigido = replace(
                dados.jogos[jogo_id],
                estado=jogo.estado,
                gols_mandante=jogo.gols_mandante,
                gols_visitante=jogo.gols_visitante,
            )
    finally:
        sessao.rollback()

    novos = replace(dados, jogos={**dados.jogos, jogo_id: corrigido})

    def ordenar(quais: Dados) -> list[Linha]:
        return _ordenar(quais, somar_palpites(quais.faixas, quais.jogos, palpites))

    atuais = {x.usuario_id: x for x in ordenar(dados)}
    linhas = [
        LinhaDaPrevia(
            pessoa=_pessoa(dados, x.usuario_id),
            posicao_atual=atuais[x.usuario_id].posicao,
            posicao=x.posicao,
            total_atual=atuais[x.usuario_id].total,
            total=x.total,
        )
        for x in ordenar(novos)
    ]
    return PreviaSaida(
        mudam=sum(x.total != x.total_atual for x in linhas), linhas=linhas
    )
