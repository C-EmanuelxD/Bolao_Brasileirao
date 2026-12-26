from collections.abc import Mapping
from datetime import datetime

from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.modules.auth.models import Usuario
from app.modules.auth.schemas import Leitor
from app.modules.bolao import service as bolao_service
from app.modules.bolao.pontuacao import Faixa, Placar
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.jogos.models import Clube, Jogo
from app.modules.jogos.schemas import ClubeSaida
from app.modules.palpites import repository
from app.modules.palpites.models import MAXIMO_DE_GOLS, Palpite, PalpiteCampeao
from app.modules.palpites.schemas import (
    CampeaoDePessoa,
    CampeaoEntrada,
    CampeaoSaida,
    CampeoesDeTodos,
    JogoComPalpite,
    MeuCampeao,
    PalpiteDePessoa,
    PalpiteEntrada,
    PalpiteSaida,
    PalpitesDoJogo,
    Pendentes,
    PessoaSaida,
    ResultadoCampeao,
    ResultadoPalpite,
    ResultadosPalpites,
    RodadaPalpites,
    Situacao,
)
from app.modules.ranking.calculo import Avaliacao, JogoCalculo, avaliar

CONFLITO = "O palpite foi mudado em outro aparelho. Escolha qual vale."
FORA_DO_PRAZO = "O prazo deste palpite terminou"


def _exigir_participacao(usuario: Usuario) -> None:
    if not usuario.participa:
        raise ErroApi(403, "Sua conta está fora do bolão e não pode palpitar")


# Placares


def palpites_da_rodada(
    sessao: Session, usuario: Usuario | Leitor, rodada: int | None, agora: datetime
) -> RodadaPalpites:
    numero = rodada or jogos_repository.numero_rodada_atual(sessao)
    jogos = jogos_repository.listar_jogos(sessao, numero) if numero else []
    if numero is None or not jogos:
        raise ErroApi(404, "Rodada não encontrada")
    palpites = repository.palpites_da_pessoa(sessao, usuario.id, (j.id for j in jogos))
    faixas = bolao_service.obter(sessao).faixas
    itens = []
    for jogo in jogos:
        palpite = palpites.get(jogo.id)
        avaliacao = _avaliar(faixas, jogo, palpite)
        itens.append(
            JogoComPalpite(
                jogo=jogos_service.jogo_saida(jogo, agora),
                palpite=_palpite_saida(palpite),
                situacao_pontos=avaliacao.situacao,
                faixa=avaliacao.faixa,
                pontos=avaliacao.pontos,
            )
        )
    return RodadaPalpites(
        agora=agora,
        rodada=numero,
        abertos_sem_palpite=sum(
            usuario.participa and i.jogo.palpite_aberto and i.palpite is None
            for i in itens
        ),
        jogos=itens,
    )


def pendentes(
    sessao: Session, usuario: Usuario | Leitor, limite: int, agora: datetime
) -> Pendentes:
    jogos = (
        repository.jogos_abertos_sem_palpite(sessao, usuario.id, agora)
        if usuario.participa
        else []
    )
    return Pendentes(
        agora=agora,
        total=len(jogos),
        jogos=[jogos_service.jogo_saida(j, agora) for j in jogos[:limite]],
    )


def salvar(
    sessao: Session, usuario: Usuario, entradas: list[PalpiteEntrada], agora: datetime
) -> ResultadosPalpites:
    """Cada jogo é decidido sozinho: um recusado não impede os outros."""
    _exigir_participacao(usuario)
    repository.travar_usuario(sessao, usuario.id)
    ids = [e.jogo_id for e in entradas]
    jogos = repository.jogos_por_id(sessao, ids)
    palpites = repository.palpites_da_pessoa(sessao, usuario.id, ids)
    resultados = []
    for entrada in entradas:
        jogo, atual = jogos.get(entrada.jogo_id), palpites.get(entrada.jogo_id)
        situacao, mensagem = _decidir(jogo, atual, entrada, agora)
        if situacao is Situacao.CONFIRMADO:
            atual = _gravar(sessao, usuario.id, atual, entrada, agora)
        resultados.append(
            ResultadoPalpite(
                jogo_id=entrada.jogo_id,
                situacao=situacao,
                mensagem=mensagem,
                palpite=_palpite_saida(atual),
            )
        )
    sessao.commit()
    return ResultadosPalpites(agora=agora, resultados=resultados)


def _decidir(
    jogo: Jogo | None, atual: Palpite | None, entrada: PalpiteEntrada, agora: datetime
) -> tuple[Situacao, str | None]:
    if jogo is None:
        return Situacao.INVALIDO, "Jogo não encontrado"
    placar = (entrada.gols_mandante, entrada.gols_visitante)
    if None in placar:
        return Situacao.INVALIDO, "Informe os gols dos dois times"
    if not all(0 <= gols <= MAXIMO_DE_GOLS for gols in placar):
        return Situacao.INVALIDO, f"Os gols vão de 0 a {MAXIMO_DE_GOLS}"
    # Antes do prazo: um reenvio do que já está gravado continua confirmado.
    if atual and placar == (atual.gols_mandante, atual.gols_visitante):
        return Situacao.CONFIRMADO, None
    if not jogos_service.palpite_aberto(jogo, agora):
        return Situacao.RECUSADO, FORA_DO_PRAZO
    if _mudou_em_outro_aparelho(atual, entrada.versao):
        return Situacao.CONFLITO, CONFLITO
    return Situacao.CONFIRMADO, None


def _mudou_em_outro_aparelho(
    atual: Palpite | PalpiteCampeao | None, versao_vista: int
) -> bool:
    return atual is not None and atual.versao != versao_vista


def _gravar(
    sessao: Session,
    usuario_id: int,
    atual: Palpite | None,
    entrada: PalpiteEntrada,
    agora: datetime,
) -> Palpite:
    novo = {
        "gols_mandante": entrada.gols_mandante,
        "gols_visitante": entrada.gols_visitante,
    }
    if atual is None:
        atual = Palpite(
            usuario_id=usuario_id,
            jogo_id=entrada.jogo_id,
            versao=1,
            criado_em=agora,
            atualizado_em=agora,
            **novo,
        )
        sessao.add(atual)
    elif any(getattr(atual, nome) != valor for nome, valor in novo.items()):
        for nome, valor in novo.items():
            setattr(atual, nome, valor)
        atual.versao += 1
        atual.atualizado_em = agora
    return atual


def palpites_do_jogo(
    sessao: Session, usuario: Usuario | Leitor, jogo_id: int, agora: datetime
) -> PalpitesDoJogo:
    jogo = sessao.get(Jogo, jogo_id)
    if jogo is None:
        raise ErroApi(404, "Jogo não encontrado")
    meu = repository.palpites_da_pessoa(sessao, usuario.id, [jogo_id]).get(jogo_id)
    # RN04: vale para todos, inclusive para o administrador.
    revelado = jogo.comecou_em is not None
    linhas = repository.pessoas_e_palpites(sessao, jogo_id) if revelado else []
    faixas = bolao_service.obter(sessao).faixas
    palpites = []
    for pessoa, palpite in linhas:
        if palpite is None:
            continue
        avaliacao = _avaliar(faixas, jogo, palpite)
        palpites.append(
            PalpiteDePessoa(
                pessoa=PessoaSaida.model_validate(pessoa),
                gols_mandante=palpite.gols_mandante,
                gols_visitante=palpite.gols_visitante,
                faixa=avaliacao.faixa,
                pontos=avaliacao.pontos,
            )
        )
    return PalpitesDoJogo(
        agora=agora,
        jogo=jogos_service.jogo_saida(jogo, agora),
        meu_palpite=_palpite_saida(meu),
        revelado=revelado,
        situacao_pontos=_avaliar(faixas, jogo, meu).situacao,
        palpites=palpites,
        sem_palpite=[
            PessoaSaida.model_validate(pessoa)
            for pessoa, palpite in linhas
            if palpite is None
        ],
    )


def _avaliar(
    faixas: Mapping[Faixa, int | None], jogo: Jogo, palpite: Palpite | None
) -> Avaliacao:
    calculo = JogoCalculo(
        jogo.id, jogo.rodada, jogo.estado, jogo.gols_mandante, jogo.gols_visitante
    )
    placar = palpite and Placar(palpite.gols_mandante, palpite.gols_visitante)
    return avaliar(faixas, calculo, placar)


def _palpite_saida(palpite: Palpite | None) -> PalpiteSaida | None:
    return PalpiteSaida.model_validate(palpite) if palpite else None


# Campeão


def meu_campeao(
    sessao: Session, usuario: Usuario | Leitor, agora: datetime
) -> MeuCampeao:
    campeonato = jogos_service.campeonato(sessao, agora)
    return MeuCampeao(
        agora=agora,
        fecha_em=campeonato.fecha_em,
        aberto=not campeonato.fechado,
        palpite=_campeao_saida(sessao.get(PalpiteCampeao, usuario.id)),
    )


def salvar_campeao(
    sessao: Session, usuario: Usuario, entrada: CampeaoEntrada, agora: datetime
) -> ResultadoCampeao:
    _exigir_participacao(usuario)
    repository.travar_usuario(sessao, usuario.id)
    atual = sessao.get(PalpiteCampeao, usuario.id)
    clube = sessao.get(Clube, entrada.clube_id)

    def responder(situacao: Situacao, mensagem: str | None = None) -> ResultadoCampeao:
        return ResultadoCampeao(
            agora=agora,
            situacao=situacao,
            mensagem=mensagem,
            palpite=_campeao_saida(atual),
        )

    if clube is None:
        return responder(Situacao.INVALIDO, "Clube não encontrado")
    if atual and atual.clube_id == clube.id:
        return responder(Situacao.CONFIRMADO)
    if jogos_service.campeonato(sessao, agora).fechado:
        return responder(Situacao.RECUSADO, FORA_DO_PRAZO)
    if _mudou_em_outro_aparelho(atual, entrada.versao):
        return responder(Situacao.CONFLITO, CONFLITO)

    if atual is None:
        atual = PalpiteCampeao(usuario_id=usuario.id, versao=0, criado_em=agora)
        sessao.add(atual)
    atual.clube = clube
    atual.versao += 1
    atual.atualizado_em = agora
    sessao.commit()
    return responder(Situacao.CONFIRMADO)


def campeoes_de_todos(sessao: Session, agora: datetime) -> CampeoesDeTodos:
    revelado = jogos_service.campeonato(sessao, agora).em_andamento
    linhas = repository.pessoas_e_campeoes(sessao) if revelado else []
    return CampeoesDeTodos(
        agora=agora,
        revelado=revelado,
        palpites=[
            CampeaoDePessoa(
                pessoa=PessoaSaida.model_validate(pessoa),
                clube=ClubeSaida.model_validate(palpite.clube),
            )
            for pessoa, palpite in linhas
            if palpite
        ],
        sem_palpite=[
            PessoaSaida.model_validate(pessoa)
            for pessoa, palpite in linhas
            if palpite is None
        ],
    )


def _campeao_saida(palpite: PalpiteCampeao | None) -> CampeaoSaida | None:
    return CampeaoSaida.model_validate(palpite) if palpite else None
