from datetime import datetime

from sqlalchemy.orm import Session

from app.core.erros import ErroApi
from app.modules.auditoria import service as auditoria
from app.modules.auditoria.models import Acao
from app.modules.auth.models import Usuario
from app.modules.auth.schemas import Leitor
from app.modules.bolao import service as bolao_service
from app.modules.homologacao import trava
from app.modules.pagamentos import repository
from app.modules.pagamentos.models import Pagamento, SituacaoPagamento
from app.modules.pagamentos.premios import dividir
from app.modules.pagamentos.schemas import (
    InscricaoSaida,
    PagamentoSaida,
    PagamentosSaida,
    PremioSaida,
    PremiosSaida,
)
from app.modules.sincronizacao.eventos import eventos

S = SituacaoPagamento
ORDEM = {S.AGUARDANDO: 0, S.NAO_ENCONTRADO: 1, S.PENDENTE: 1, S.PAGO: 2}


def _situacao(pagamento: Pagamento | None) -> SituacaoPagamento:
    return pagamento.situacao if pagamento else S.PENDENTE


def _venceu(limite: datetime | None, agora: datetime) -> bool:
    return limite is not None and limite <= agora


def _pode_confirmar(
    situacao: SituacaoPagamento, valor: int | None, venceu: bool
) -> bool:
    """Aviso só é aceito dentro do prazo, então ainda vale depois dele (RN12)."""
    if valor is None or situacao is S.PAGO:
        return False
    return situacao is S.AGUARDANDO or not venceu


# Leituras


def inscricao(
    sessao: Session, usuario: Usuario | Leitor, agora: datetime
) -> InscricaoSaida:
    regras = bolao_service.obter(sessao)
    limite = bolao_service.limite_pagamento(sessao, regras)
    pagamento = sessao.get(Pagamento, usuario.id)
    situacao = _situacao(pagamento) if usuario.participa else None
    return InscricaoSaida(
        situacao=situacao,
        inscricao_centavos=regras.inscricao_centavos,
        avisou_em=pagamento and pagamento.avisou_em,
        pago_em=pagamento and pagamento.pago_em,
        pagamento_ate=limite,
        pode_avisar=situacao in (S.PENDENTE, S.NAO_ENCONTRADO)
        and regras.inscricao_centavos is not None
        and not _venceu(limite, agora)
        and not trava.homologado(sessao),
    )


def listar(sessao: Session, agora: datetime) -> PagamentosSaida:
    regras = bolao_service.obter(sessao)
    valor = regras.inscricao_centavos
    limite = bolao_service.limite_pagamento(sessao, regras)
    venceu = _venceu(limite, agora)
    aberto = not trava.homologado(sessao)
    pessoas = [
        _pagamento_saida(usuario, pagamento, valor, venceu, aberto)
        for usuario, pagamento in repository.listar(sessao)
    ]
    pessoas.sort(key=lambda p: ORDEM[p.situacao])  # mantém a ordem dos nomes
    pagos = [p.valor_centavos for p in pessoas if p.situacao is S.PAGO]
    pendentes = len(pessoas) - len(pagos)
    return PagamentosSaida(
        inscricao_centavos=valor,
        pagamento_ate=limite,
        pagos=len(pagos),
        pendentes=pendentes,
        total_pago_centavos=sum(pagos),
        total_pendente_centavos=None if valor is None else pendentes * valor,
        pessoas=pessoas,
    )


def _pagamento_saida(
    usuario: Usuario,
    pagamento: Pagamento | None,
    valor: int | None,
    venceu: bool,
    aberto: bool = True,
) -> PagamentoSaida:
    situacao = _situacao(pagamento)
    return PagamentoSaida(
        usuario_id=usuario.id,
        nome=usuario.nome,
        email=usuario.email,
        ativo=usuario.ativo,
        situacao=situacao,
        avisou_em=pagamento and pagamento.avisou_em,
        pago_em=pagamento and pagamento.pago_em,
        valor_centavos=pagamento and pagamento.valor_centavos,
        pode_confirmar=aberto and _pode_confirmar(situacao, valor, venceu),
    )


def premios(sessao: Session) -> PremiosSaida:
    regras = bolao_service.obter(sessao)
    pagos = repository.valores_pagos(sessao)
    divisao = dividir(sum(pagos.values()), regras.taxa, regras.rateio)
    return PremiosSaida(
        inscricao_centavos=regras.inscricao_centavos,
        pagantes=len(pagos),
        arrecadado_centavos=divisao.arrecadado,
        taxa=regras.taxa,
        taxa_centavos=divisao.taxa,
        premios=[
            PremioSaida(lugar=lugar, percentual=percentual, valor_centavos=valor)
            for lugar, (percentual, valor) in enumerate(
                zip(regras.rateio, divisao.premios, strict=True), 1
            )
        ],
        sem_dono_centavos=sum(divisao.premios[len(pagos) :]),
    )


# Aviso do participante


def avisar(sessao: Session, usuario: Usuario, agora: datetime) -> InscricaoSaida:
    """Não muda o status oficial: só o administrador confirma (RN23)."""
    trava.travar_aberto(sessao)
    pagamento = _para_mudar(sessao, usuario)
    if pagamento.situacao is S.PAGO:
        raise ErroApi(409, "Sua inscrição já está paga")
    if pagamento.situacao is not S.AGUARDANDO:
        _exigir_valor_e_prazo(sessao, agora)
        pagamento.avisou_em, pagamento.recusado_em = agora, None
        _gravar(sessao, pagamento)
    return inscricao(sessao, usuario, agora)


def desfazer_aviso(
    sessao: Session, usuario: Usuario, agora: datetime
) -> InscricaoSaida:
    trava.travar_aberto(sessao)
    pagamento = _para_mudar(sessao, usuario)
    if pagamento.situacao is S.PAGO:
        raise ErroApi(409, "O pagamento já foi confirmado. Fale com o administrador")
    if pagamento.situacao is S.AGUARDANDO:
        pagamento.avisou_em = None
        _gravar(sessao, pagamento)
    return inscricao(sessao, usuario, agora)


# Ações do administrador


def confirmar(
    sessao: Session, usuario_id: int, admin: Usuario, agora: datetime
) -> PagamentoSaida:
    trava.travar_aberto(sessao)
    usuario = _buscar(sessao, usuario_id)
    pagamento = _para_mudar(sessao, usuario)
    antes = pagamento.situacao
    if antes is not S.PAGO:  # repetir a confirmação não muda nada
        if antes is S.AGUARDANDO:
            valor = _exigir_valor(sessao)
        else:
            valor = _exigir_valor_e_prazo(sessao, agora)
        pagamento.pago_em, pagamento.valor_centavos = agora, valor
        pagamento.confirmado_por, pagamento.recusado_em = admin.id, None
        depois = {"situacao": S.PAGO, "valor_centavos": valor}
        _auditar(
            sessao, admin, Acao.PAGAMENTO_CONFIRMADO, usuario, antes, depois, agora
        )
        _gravar(sessao, pagamento)
    return _resposta(sessao, usuario, pagamento, agora)


def recusar(
    sessao: Session, usuario_id: int, admin: Usuario, agora: datetime
) -> PagamentoSaida:
    trava.travar_aberto(sessao)
    usuario = _buscar(sessao, usuario_id)
    pagamento = _para_mudar(sessao, usuario)
    if pagamento.situacao is not S.AGUARDANDO:
        raise ErroApi(409, "Não há aviso de pagamento para recusar")
    antes = pagamento.situacao
    pagamento.avisou_em, pagamento.recusado_em = None, agora
    depois = {"situacao": S.NAO_ENCONTRADO}
    _auditar(sessao, admin, Acao.AVISO_RECUSADO, usuario, antes, depois, agora)
    _gravar(sessao, pagamento)
    return _resposta(sessao, usuario, pagamento, agora)


def desfazer(
    sessao: Session, usuario_id: int, admin: Usuario, agora: datetime
) -> PagamentoSaida:
    trava.travar_aberto(sessao)
    usuario = _buscar(sessao, usuario_id)
    pagamento = _para_mudar(sessao, usuario)
    if pagamento.situacao is not S.PAGO:
        raise ErroApi(409, "Este pagamento não está confirmado")
    antes = {"situacao": S.PAGO, "valor_centavos": pagamento.valor_centavos}
    pagamento.pago_em = pagamento.valor_centavos = pagamento.confirmado_por = None
    pagamento.avisou_em = pagamento.recusado_em = None
    depois = {"situacao": S.PENDENTE}
    _auditar(sessao, admin, Acao.PAGAMENTO_DESFEITO, usuario, antes, depois, agora)
    _gravar(sessao, pagamento)
    return _resposta(sessao, usuario, pagamento, agora)


# Apoio


def _buscar(sessao: Session, usuario_id: int) -> Usuario:
    usuario = sessao.get(Usuario, usuario_id, populate_existing=True)
    if usuario is None:
        raise ErroApi(404, "Participante não encontrado")
    return usuario


def _para_mudar(sessao: Session, usuario: Usuario) -> Pagamento:
    """Chame depois de travar: relê a linha, que outro pedido pode ter mudado."""
    if not usuario.participa:
        raise ErroApi(409, "Esta conta não participa do bolão")
    pagamento = sessao.get(Pagamento, usuario.id, populate_existing=True)
    return pagamento or Pagamento(usuario_id=usuario.id)


def _exigir_valor(sessao: Session) -> int:
    valor = bolao_service.obter(sessao).inscricao_centavos
    if valor is None:
        raise ErroApi(409, "O valor da inscrição ainda não foi definido")
    return valor


def _exigir_valor_e_prazo(sessao: Session, agora: datetime) -> int:
    valor = _exigir_valor(sessao)
    regras = bolao_service.obter(sessao)
    if _venceu(bolao_service.limite_pagamento(sessao, regras), agora):
        raise ErroApi(409, "O prazo para pagar a inscrição terminou")
    return valor


def _auditar(
    sessao: Session,
    admin: Usuario,
    acao: Acao,
    usuario: Usuario,
    antes: SituacaoPagamento | dict,
    depois: dict,
    agora: datetime,
) -> None:
    if not isinstance(antes, dict):
        antes = {"situacao": antes}
    auditoria.registrar(sessao, admin, acao, usuario.id, antes, depois, agora)


def _gravar(sessao: Session, pagamento: Pagamento) -> None:
    sessao.add(pagamento)
    sessao.commit()
    # Sem nome nem valor: o aviso chega a todas as telas abertas.
    eventos.publicar({"tipo": "pagamentos_atualizados"})


def _resposta(
    sessao: Session, usuario: Usuario, pagamento: Pagamento, agora: datetime
) -> PagamentoSaida:
    regras = bolao_service.obter(sessao)
    venceu = _venceu(bolao_service.limite_pagamento(sessao, regras), agora)
    return _pagamento_saida(usuario, pagamento, regras.inscricao_centavos, venceu)
