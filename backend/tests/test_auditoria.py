import pytest
from sqlalchemy import select

from app.modules.auditoria.models import Auditoria
from app.modules.auth import repository as auth_repository
from app.modules.jogos import service as jogos_service
from tests.conftest import AGORA, jogo_externo


def test_edicao_de_participante_fica_no_historico_sem_dados_pessoais(
    cliente, admin, criar_conta
):
    url = f"/api/participantes/{criar_conta()}"
    mudanca = {"nome": "Ana Lima", "email": "nova@example.com", "ativo": False}
    assert cliente.patch(url, json=mudanca, headers=admin).status_code == 200
    # Repetir não muda nada, então não registra de novo.
    assert cliente.patch(url, json=mudanca, headers=admin).status_code == 200

    r = cliente.get("/api/auditoria", headers=admin)
    [registro] = r.json()["itens"]
    assert (registro["administrador"], registro["acao"]) == (
        "Admin",
        "participante_editado",
    )
    assert registro["antes"] == {"ativo": True}
    assert registro["depois"] == {
        "ativo": False,
        "nome": "alterado",
        "email": "alterado",
    }
    assert "Ana Lima" not in r.text and "example.com" not in r.text


def test_registro_e_desfeito_se_a_mudanca_falhar(
    cliente, sessao, admin, criar_conta, monkeypatch
):
    usuario_id = criar_conta()
    # Simula outro cadastro com o mesmo e-mail logo depois da conferência.
    monkeypatch.setattr(auth_repository, "usuario_por_email", lambda *_: None)
    r = cliente.patch(
        f"/api/participantes/{usuario_id}",
        json={"email": "admin@example.com"},
        headers=admin,
    )
    assert r.status_code == 409
    assert sessao.scalars(select(Auditoria)).all() == []


def test_paginas_e_filtro(cliente, admin, criar_conta):
    url = f"/api/participantes/{criar_conta()}"
    for ativo in (False, True, False):
        cliente.patch(url, json={"ativo": ativo}, headers=admin)
    r = cliente.get(
        "/api/auditoria", params={"pagina": 2, "por_pagina": 2}, headers=admin
    ).json()
    assert (r["total"], [i["id"] for i in r["itens"]]) == (3, [1])
    r = cliente.get(
        "/api/auditoria", params={"acao": "zona_corrigida"}, headers=admin
    ).json()
    assert r == {"total": 0, "itens": []}


@pytest.mark.parametrize("metodo", ["put", "patch", "delete", "post"])
def test_historico_nao_pode_ser_alterado(cliente, admin, metodo):
    assert getattr(cliente, metodo)("/api/auditoria", headers=admin).status_code == 405


def test_so_o_administrador_ve(cliente, criar_conta, entrar):
    assert cliente.get("/api/auditoria").status_code == 401
    criar_conta()
    assert cliente.get("/api/auditoria", headers=entrar()).status_code == 403


def test_correcao_de_zona(cliente, sessao, fonte, admin, criar_conta, entrar):
    jogos_service.aplicar_jogos(sessao, [jogo_externo()], AGORA)
    jogos_service.aplicar_classificacao(sessao, fonte.linhas, AGORA)
    sessao.commit()
    url = "/api/clubes/1/zona"

    def zona():
        [linha] = cliente.get("/api/classificacao", headers=admin).json()
        return linha["zona"], linha["zona_corrigida"]

    assert zona() == ("nenhuma", False)
    libertadores = {"zona": "libertadores"}
    assert cliente.patch(url, json=libertadores, headers=admin).status_code == 204
    # A sincronização seguinte não desfaz a correção.
    jogos_service.aplicar_classificacao(sessao, fonte.linhas, AGORA)
    sessao.commit()
    assert zona() == ("libertadores", True)
    assert cliente.patch(url, json={"zona": None}, headers=admin).status_code == 204
    assert zona() == ("nenhuma", False)
    assert cliente.get("/api/auditoria", headers=admin).json()["total"] == 2

    assert cliente.patch(url, json={"zona": "x"}, headers=admin).status_code == 422
    assert cliente.patch(url, json={}, headers=admin).status_code == 422
    inexistente = cliente.patch("/api/clubes/99/zona", json=libertadores, headers=admin)
    assert inexistente.status_code == 404
    criar_conta()
    assert cliente.patch(url, json=libertadores, headers=entrar()).status_code == 403
