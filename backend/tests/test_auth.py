import re
from datetime import timedelta

import jwt
import pytest
from sqlalchemy import select, update

from app.core import seguranca
from app.core.config import settings
from app.core.erros import ErroApi
from app.core.tempo import agora_utc
from app.main import app
from app.modules.auth import service
from app.modules.auth.dependencias import COOKIE
from app.modules.auth.models import Sessao, TokenSenha, Usuario
from app.services.email.brevo import obter_email
from tests.conftest import SENHA

EMAIL = "ana@example.com"
NOVA = "outra-senha-boa"


def login(cliente, email=EMAIL, senha=SENHA):
    return cliente.post("/api/auth/login", json={"email": email, "senha": senha})


def eu(cliente, cabecalho=None):
    return cliente.get("/api/auth/eu", headers=cabecalho).status_code


def renovar(cliente, cookie=None, **cabecalhos):
    if cookie:
        cliente.cookies.clear()
        cabecalhos["Cookie"] = f"{COOKIE}={cookie}"
    return cliente.post("/api/auth/renovar", headers=cabecalhos)


def desativar(fabrica, usuario_id):
    with fabrica() as sessao:
        sessao.execute(
            update(Usuario).where(Usuario.id == usuario_id).values(ativo=False)
        )
        sessao.commit()


# Login


def test_login_devolve_jwt_e_cookie_protegido(cliente, criar_conta, monkeypatch):
    monkeypatch.setattr(settings, "cookie_seguro", True)
    criar_conta()
    resposta = login(cliente, "  Ana@Example.com ")
    assert resposta.status_code == 200
    corpo = resposta.json()
    assert (corpo["usuario"]["email"], corpo["expira_em_segundos"]) == (EMAIL, 604800)
    assert "senha" not in resposta.text
    cookie = resposta.headers["set-cookie"]
    for parte in ("HttpOnly", "Secure", "SameSite=lax", "Path=/api/auth"):
        assert parte in cookie
    assert resposta.headers["cache-control"] == "no-store"
    assert eu(cliente, {"Authorization": f"Bearer {corpo['token_acesso']}"}) == 200


def test_banco_guarda_so_hashes(cliente, criar_conta, sessao):
    criar_conta()
    login(cliente)
    registro = sessao.scalar(select(Sessao))
    assert registro.token_hash == seguranca.hash_token(cliente.cookies[COOKIE])
    assert sessao.scalar(select(Usuario)).senha_hash.startswith("$argon2id$")


def test_senha_errada_e_conta_inexistente_tem_a_mesma_resposta(cliente, criar_conta):
    criar_conta()
    errada, inexistente = (
        login(cliente, senha="errada"),
        login(cliente, "x@example.com"),
    )
    assert errada.status_code == inexistente.status_code == 401
    assert errada.json() == inexistente.json()


def test_conta_desativada_nao_entra_e_perde_o_acesso(
    cliente, criar_conta, entrar, fabrica
):
    usuario_id = criar_conta()
    cabecalho = entrar()
    desativar(fabrica, usuario_id)
    assert eu(cliente, cabecalho) == 401
    assert renovar(cliente).status_code == 401
    assert login(cliente).status_code == 403
    assert login(cliente, senha="errada").status_code == 401


def test_limite_de_tentativas_por_email_e_ip(cliente, criar_conta):
    criar_conta()
    assert [login(cliente, senha="errada").status_code for _ in range(6)] == [
        401
    ] * 5 + [429]
    bloqueado = login(cliente)
    assert (bloqueado.status_code, bloqueado.headers["retry-after"]) == (429, "900")


def test_bloqueio_acaba_em_15_minutos_e_acerto_zera_a_contagem(
    fabrica, criar_conta, monkeypatch
):
    criar_conta()
    agora = agora_utc()

    def tentar(senha, ip="1.1.1.1", quando=agora):
        with fabrica() as sessao:
            try:
                service.entrar(sessao, EMAIL, senha, ip, quando)
                return 200
            except ErroApi as erro:
                return erro.status

    monkeypatch.setattr(settings, "jwt_segredo", "j" * 40)
    assert [tentar("errada") for _ in range(4)] == [401] * 4
    assert tentar(SENHA) == 200
    assert [tentar("errada") for _ in range(5)] == [401] * 5
    assert tentar(SENHA) == 429
    assert tentar(SENHA, ip="2.2.2.2") == 200
    assert tentar(SENHA, quando=agora + timedelta(minutes=16)) == 200
    # Muitos endereços diferentes esbarram no limite por e-mail.
    depois = agora + timedelta(hours=1)
    falhas = [tentar("errada", f"3.3.3.{n}", depois) for n in range(21)]
    assert falhas == [401] * 20 + [429]


# JWT


def test_jwt_invalido_e_recusado(cliente, criar_conta, entrar, sessao):
    criar_conta()
    valido = entrar()["Authorization"].removeprefix("Bearer ")
    sid = sessao.scalar(select(Sessao.id))
    dados = jwt.decode(valido, options={"verify_signature": False})
    cabeca, corpo, assinatura = valido.split(".")
    ruins = [
        seguranca.criar_jwt(1, sid, agora_utc() - timedelta(days=7, seconds=1)),
        jwt.encode(dados, "outro-segredo" * 4, algorithm="HS256"),
        jwt.encode(dados, None, algorithm="none"),
        f"{cabeca}.{corpo}.{assinatura[::-1]}",
        seguranca.criar_jwt(1, 999, agora_utc()),
        "lixo",
    ]
    assert eu(cliente, {"Authorization": f"Bearer {valido}"}) == 200
    for ruim in ruins:
        assert eu(cliente, {"Authorization": f"Bearer {ruim}"}) == 401
    assert eu(cliente) == 401


def test_sem_segredo_o_login_nao_funciona(cliente, criar_conta, monkeypatch):
    criar_conta()
    monkeypatch.setattr(settings, "jwt_segredo", "curto")
    assert login(cliente).status_code == 503


# Renovação e saída


def test_renovar_troca_o_token(cliente, criar_conta, entrar):
    criar_conta()
    entrar()
    antigo = cliente.cookies[COOKIE]
    resposta = renovar(cliente)
    assert resposta.status_code == 200
    assert cliente.cookies[COOKIE] != antigo
    assert (
        eu(cliente, {"Authorization": f"Bearer {resposta.json()['token_acesso']}"})
        == 200
    )


def test_token_antigo_vale_60_segundos_e_depois_encerra_a_sessao(
    cliente, criar_conta, entrar, fabrica
):
    criar_conta()
    entrar()
    antigo = cliente.cookies[COOKIE]
    novo = renovar(cliente).cookies[COOKIE]
    outra_aba = renovar(cliente, antigo)
    assert outra_aba.status_code == 200
    assert "set-cookie" not in outra_aba.headers

    with fabrica() as sessao:
        passado = agora_utc() - timedelta(seconds=61)
        sessao.execute(update(Sessao).values(renovada_em=passado))
        sessao.commit()
    assert renovar(cliente, antigo).status_code == 401
    assert renovar(cliente, novo).status_code == 401


def test_sessao_vence(cliente, criar_conta, entrar, fabrica):
    criar_conta()
    cabecalho = entrar()
    with fabrica() as sessao:
        sessao.execute(update(Sessao).values(expira_em=agora_utc()))
        sessao.commit()
    assert eu(cliente, cabecalho) == 401
    assert renovar(cliente).status_code == 401


def test_sair_invalida_o_jwt_na_hora(cliente, criar_conta, entrar):
    criar_conta()
    cabecalho = entrar()
    cookie = cliente.cookies[COOKIE]
    assert cliente.post("/api/auth/sair").status_code == 204
    assert COOKIE not in cliente.cookies
    assert eu(cliente, cabecalho) == 401
    assert renovar(cliente, cookie).status_code == 401
    assert cliente.post("/api/auth/sair").status_code == 204


@pytest.mark.parametrize(
    ("origem", "esperado"),
    [
        ("https://malicioso.example", 403),
        ("null", 403),
        ("https://bolao.example.com", 200),
        ("http://testserver", 200),
    ],
)
def test_renovar_confere_a_origem(cliente, criar_conta, entrar, origem, esperado):
    criar_conta()
    entrar()
    assert renovar(cliente, Origin=origem).status_code == esperado


# Senha


def test_trocar_senha_encerra_os_outros_aparelhos(cliente, criar_conta, entrar):
    criar_conta()
    outro, este = entrar(), entrar()
    dados = {"senha_atual": "errada", "senha_nova": NOVA}
    assert cliente.post("/api/auth/senha", json=dados, headers=este).status_code == 400
    dados["senha_atual"] = SENHA
    assert cliente.post("/api/auth/senha", json=dados, headers=este).status_code == 204
    assert (eu(cliente, este), eu(cliente, outro)) == (200, 401)
    assert (login(cliente).status_code, login(cliente, senha=NOVA).status_code) == (
        401,
        200,
    )


def test_senha_curta_e_recusada(cliente, criar_conta, entrar):
    criar_conta()
    dados = {"senha_atual": SENHA, "senha_nova": "1234567"}
    assert (
        cliente.post("/api/auth/senha", json=dados, headers=entrar()).status_code == 422
    )


def pedir(cliente, email=EMAIL):
    return cliente.post("/api/auth/senha/esqueci", json={"email": email})


def redefinir(cliente, token, senha=NOVA):
    dados = {"token": token, "senha_nova": senha}
    return cliente.post("/api/auth/senha/redefinir", json=dados).status_code


def token_do(texto):
    return re.search(r"https://bolao\.example\.com/redefinir-senha#(\S+)", texto)[1]


def test_redefinir_senha_por_email(cliente, criar_conta, entrar, correio):
    criar_conta()
    cabecalho = entrar()
    for _ in range(6):
        login(cliente, senha="errada")
    assert pedir(cliente).status_code == 202
    [(para, texto)] = correio.enviados
    assert para == EMAIL
    token = token_do(texto)
    assert redefinir(cliente, token) == 204
    assert eu(cliente, cabecalho) == 401
    assert login(cliente, senha=NOVA).status_code == 200  # também tira o bloqueio
    assert redefinir(cliente, token) == 400


def test_esqueci_nao_revela_contas_e_tem_limite(cliente, criar_conta, correio, fabrica):
    usuario_id = criar_conta()
    assert pedir(cliente, "x@example.com").json() == pedir(cliente).json()
    assert len(correio.enviados) == 1
    for _ in range(4):
        assert pedir(cliente).status_code == 202
    assert len(correio.enviados) == 3
    token = token_do(correio.enviados[-1][1])
    desativar(fabrica, usuario_id)
    assert redefinir(cliente, token) == 400


def test_link_de_senha_vence(cliente, criar_conta, correio, fabrica):
    criar_conta()
    pedir(cliente)
    with fabrica() as sessao:
        sessao.execute(update(TokenSenha).values(expira_em=agora_utc()))
        sessao.commit()
    assert redefinir(cliente, token_do(correio.enviados[0][1])) == 400


def test_falha_no_email_nao_quebra_nem_registra_o_link(
    cliente, criar_conta, correio, caplog
):
    criar_conta()
    correio.falhar = True
    assert pedir(cliente).status_code == 202
    assert "não enviado" in caplog.text
    assert "redefinir-senha" not in caplog.text


def test_sem_email_configurado_avisa(cliente, criar_conta):
    criar_conta()
    app.dependency_overrides[obter_email] = lambda: None
    assert pedir(cliente).status_code == 503
