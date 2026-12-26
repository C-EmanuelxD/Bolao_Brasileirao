from collections.abc import Mapping
from datetime import datetime
from itertools import pairwise

from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.modules.auditoria import service as auditoria
from app.modules.auditoria.models import Acao
from app.modules.auth.models import Usuario
from app.modules.bolao.models import Regras
from app.modules.bolao.pontuacao import Faixa, Placar, pontuar
from app.modules.bolao.schemas import (
    ExemploSaida,
    FaixasEntrada,
    RegrasEntrada,
    RegrasSaida,
)
from app.modules.homologacao import trava
from app.modules.jogos import repository as jogos_repository
from app.modules.jogos import service as jogos_service
from app.modules.pagamentos import repository as pagamentos_repository
from app.modules.sincronizacao.eventos import eventos

PADRAO = {
    "placar_exato": 15,
    "vencedor_e_saldo": None,
    "vencedor_e_gols": None,
    "resultado": 5,
    "gols_de_um_time": None,
    "bonus_campeao": 50,
    "inscricao_centavos": None,
    "premio_primeiro": 60,
    "premio_segundo": 25,
    "premio_terceiro": 15,
    "taxa": 0,
}
NOMES = {
    Faixa.PLACAR_EXATO: "Placar exato",
    Faixa.VENCEDOR_E_SALDO: "Vencedor e saldo de gols",
    Faixa.VENCEDOR_E_GOLS: "Vencedor e gols de um time",
    Faixa.RESULTADO: "Vencedor ou empate",
    Faixa.GOLS_DE_UM_TIME: "Gols de um time",
}
# Palpite e placar final. Os seis primeiros são os do documento de requisitos.
EXEMPLOS = [
    ((2, 1), (2, 1)),
    ((3, 2), (2, 1)),
    ((2, 0), (2, 1)),
    ((3, 0), (2, 1)),
    ((1, 1), (2, 1)),
    ((0, 2), (2, 1)),
    ((0, 0), (1, 1)),
]
RODADA_LIMITE_PADRAO = 15


def obter(sessao: Session) -> Regras:
    return sessao.get(Regras, 1) or Regras(
        id=1, rodada_limite_pagamento=RODADA_LIMITE_PADRAO, **PADRAO
    )


def limite_pagamento(sessao: Session, regras: Regras) -> datetime | None:
    """Acompanha a tabela: se o primeiro jogo da rodada mudar, o limite muda."""
    if regras.rodada_limite_pagamento is None:
        return None
    return jogos_repository.inicio_da_rodada(sessao, regras.rodada_limite_pagamento)


def consultar(sessao: Session, agora: datetime) -> RegrasSaida:
    return _saida(sessao, obter(sessao), agora)


def _saida(sessao: Session, regras: Regras, agora: datetime) -> RegrasSaida:
    campeonato = jogos_service.campeonato(sessao, agora)
    return RegrasSaida(
        **{nome: getattr(regras, nome) for nome in PADRAO},
        atualizado_em=regras.atualizado_em,
        travado=campeonato.fechado,
        trava_em=campeonato.fecha_em,
        rodada_limite_pagamento=regras.rodada_limite_pagamento,
        pagamento_ate=limite_pagamento(sessao, regras),
    )


def salvar(
    sessao: Session, dados: RegrasEntrada, admin: Usuario, agora: datetime
) -> RegrasSaida:
    _conferir_faixas(dados)
    soma = dados.premio_primeiro + dados.premio_segundo + dados.premio_terceiro
    if soma != 100:
        raise ErroApi(422, f"Os prêmios somam {soma}%. Ajuste para somar 100%")

    trava.travar_aberto(sessao)
    if jogos_service.campeonato(sessao, agora).fechado:
        raise ErroApi(409, "O campeonato começou, e as regras não mudam mais")

    regras = obter(sessao)
    mudancas = {
        nome: valor
        for nome, valor in dados.model_dump().items()
        if valor != getattr(regras, nome)
    }
    if "inscricao_centavos" in mudancas and pagamentos_repository.existe_pago(sessao):
        raise ErroApi(
            409,
            "Já há pagamentos confirmados. Desfaça-os antes de mudar a inscrição",
        )
    _gravar(sessao, regras, mudancas, admin, agora)
    return _saida(sessao, regras, agora)


def mudar_prazo_pagamento(
    sessao: Session, rodada: int | None, admin: Usuario, agora: datetime
) -> RegrasSaida:
    """Ao contrário das outras regras, pode mudar durante o campeonato (RN12)."""
    trava.travar_aberto(sessao)
    regras = obter(sessao)
    if rodada != regras.rodada_limite_pagamento:
        _gravar(sessao, regras, {"rodada_limite_pagamento": rodada}, admin, agora)
    return _saida(sessao, regras, agora)


def _gravar(
    sessao: Session, regras: Regras, mudancas: dict, admin: Usuario, agora: datetime
) -> None:
    if not mudancas:
        return
    auditoria.registrar(
        sessao,
        admin,
        Acao.REGRAS_ALTERADAS,
        None,
        {nome: getattr(regras, nome) for nome in mudancas},
        mudancas,
        agora,
    )
    for nome, valor in mudancas.items():
        setattr(regras, nome, valor)
    regras.atualizado_em = agora
    sessao.add(regras)
    sessao.commit()
    eventos.publicar({"tipo": "regras_atualizadas"})


def simular(dados: FaixasEntrada) -> list[ExemploSaida]:
    faixas = _conferir_faixas(dados)
    exemplos = []
    for palpite, placar in EXEMPLOS:
        faixa, pontos = pontuar(faixas, Placar(*palpite), Placar(*placar))
        exemplos.append(
            ExemploSaida(palpite=palpite, placar=placar, faixa=faixa, pontos=pontos)
        )
    return exemplos


def _conferir_faixas(dados: FaixasEntrada) -> Mapping[Faixa, int | None]:
    faixas = {faixa: getattr(dados, faixa.value) for faixa in Faixa}
    ligadas = [(faixa, pontos) for faixa, pontos in faixas.items() if pontos]
    if not ligadas:
        raise ErroApi(422, "Ligue pelo menos uma faixa de pontos")
    for (anterior, maximo), (faixa, pontos) in pairwise(ligadas):
        if pontos > maximo:
            raise ErroApi(
                422,
                f"“{NOMES[faixa]}” não pode valer mais que “{NOMES[anterior]}”",
            )
    return faixas
