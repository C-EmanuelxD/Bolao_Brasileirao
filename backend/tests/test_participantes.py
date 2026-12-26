from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.tempo import agora_utc
from app.main import app
from app.modules.auth.models import Perfil, Usuario
from app.modules.participantes.models import Convite
from app.services.email.brevo import obter_email
from tests.conftest import SENHA


def convidar(cliente, admin, **dados):
    resposta = cliente.post("/api/convites", json=dados, headers=admin)
    assert resposta.status_code == 201, resposta.text
    corpo = resposta.json()
    return corpo, corpo["link"].partition("https://bolao.example.com/convite#")[2]


def cadastrar(cliente, token, email="bia@example.com", **mudancas):
    dados = {"token": token, "nome": " Bia ", "email": email, "senha": SENHA} | mudancas
    return cliente.post("/api/auth/cadastro", json=dados)


def valido(cliente, token):
    return cliente.post("/api/convites/consultar", json={"token": token}).json()[
        "valido"
    ]


# Convites


def test_convite_vira_conta_de_participante_ja_conectada(cliente, admin):
    convite, token = convidar(cliente, admin)
    assert (convite["situacao"], convite["limite_usos"]) == ("valido", 1)
    assert valido(cliente, token)

    resposta = cadastrar(cliente, token)
    assert resposta.status_code == 201
    corpo = resposta.json()
    assert (corpo["usuario"]["nome"], corpo["usuario"]["perfil"]) == (
        "Bia",
        "participante",
    )
    cabecalho = {"Authorization": f"Bearer {corpo['token_acesso']}"}
    assert cliente.get("/api/auth/eu", headers=cabecalho).status_code == 200
    assert cliente.post("/api/auth/renovar").status_code == 200

    assert not valido(cliente, token)
    assert cadastrar(cliente, token, "caio@example.com").status_code == 400
    [listado] = cliente.get("/api/convites", headers=admin).json()
    assert (listado["situacao"], listado["usos"], "link" in listado) == (
        "esgotado",
        1,
        False,
    )


def test_cadastro_nao_aceita_escolher_o_perfil(cliente, admin):
    _, token = convidar(cliente, admin)
    assert cadastrar(cliente, token, perfil="admin").status_code == 422


def test_convite_vencido_revogado_ou_inventado(cliente, admin, fabrica):
    _, vencido = convidar(cliente, admin)
    with fabrica() as sessao:
        sessao.execute(
            update(Convite).values(expira_em=agora_utc() - timedelta(seconds=1))
        )
        sessao.commit()
    revogado, token = convidar(cliente, admin)
    url = f"/api/convites/{revogado['id']}"
    assert cliente.delete(url, headers=admin).status_code == 204
    assert cliente.delete("/api/convites/999", headers=admin).status_code == 404
    for ruim in (vencido, token, "x" * 43):
        assert not valido(cliente, ruim)
        assert cadastrar(cliente, ruim).status_code == 400
    situacoes = [
        c["situacao"] for c in cliente.get("/api/convites", headers=admin).json()
    ]
    assert situacoes == ["revogado", "vencido"]


def test_convite_com_email_so_serve_para_ele(cliente, admin, correio):
    convite, token = convidar(cliente, admin, email="Bia@example.com")
    assert convite["email_enviado"]
    [(para, texto)] = correio.enviados
    assert para == "bia@example.com"
    assert convite["link"] in texto
    assert cadastrar(cliente, token, "caio@example.com").status_code == 400
    assert cadastrar(cliente, token, "BIA@example.com").status_code == 201


@pytest.mark.parametrize("servico", ["falha", "ausente"])
def test_convite_e_criado_mesmo_sem_email(cliente, admin, correio, servico):
    correio.falhar = True
    if servico == "ausente":
        app.dependency_overrides[obter_email] = lambda: None
    convite, token = convidar(cliente, admin, email="bia@example.com")
    assert not convite["email_enviado"]
    assert valido(cliente, token)


def test_email_ja_cadastrado_nao_gasta_o_convite(cliente, admin):
    _, token = convidar(cliente, admin)
    assert cadastrar(cliente, token, "admin@example.com").status_code == 409
    assert valido(cliente, token)
    dados = {"email": "admin@example.com"}
    assert cliente.post("/api/convites", json=dados, headers=admin).status_code == 409


@pytest.mark.parametrize(
    "dados",
    [
        {"limite_usos": 0},
        {"limite_usos": 51},
        {"validade_dias": 31},
        {"email": "bia@example.com", "limite_usos": 2},
        {"email": "invalido"},
    ],
)
def test_convite_com_dados_invalidos(cliente, admin, dados):
    assert cliente.post("/api/convites", json=dados, headers=admin).status_code == 422


def test_cadastros_simultaneos_respeitam_o_limite(cliente, admin, sessao):
    _, token = convidar(cliente, admin, limite_usos=3)
    with ThreadPoolExecutor(8) as grupo:
        respostas = list(
            grupo.map(
                lambda n: cadastrar(cliente, token, f"p{n}@example.com"), range(8)
            )
        )
    assert sorted(r.status_code for r in respostas) == [201] * 3 + [400] * 5
    assert sessao.scalar(select(func.count(Usuario.id))) == 4


def test_mesmo_email_simultaneo_cria_uma_conta(cliente, admin):
    tokens = [convidar(cliente, admin)[1] for _ in range(4)]
    with ThreadPoolExecutor(4) as grupo:
        respostas = list(grupo.map(lambda t: cadastrar(cliente, t), tokens))
    assert sorted(r.status_code for r in respostas) == [201, 409, 409, 409]


# Participantes


def test_editar_participante(cliente, admin, criar_conta):
    ana = criar_conta()
    url = f"/api/participantes/{ana}"
    corpo = cliente.patch(url, json={"nome": "Ana Lima"}, headers=admin).json()
    assert (corpo["nome"], corpo["email"], corpo["ativo"]) == (
        "Ana Lima",
        "ana@example.com",
        True,
    )
    repetido = {"email": "admin@example.com"}
    assert cliente.patch(url, json=repetido, headers=admin).status_code == 409
    assert cliente.patch(url, json={"senha": "x"}, headers=admin).status_code == 422
    assert (
        cliente.patch("/api/participantes/99", json={}, headers=admin).status_code
        == 404
    )
    nomes = [p["nome"] for p in cliente.get("/api/participantes", headers=admin).json()]
    assert nomes == ["Admin", "Ana Lima"]


def test_desativar_tira_o_acesso_e_reativar_devolve(
    cliente, admin, criar_conta, entrar
):
    ana = criar_conta()
    cabecalho = entrar()
    url = f"/api/participantes/{ana}"
    assert cliente.patch(url, json={"ativo": False}, headers=admin).status_code == 200
    assert cliente.get("/api/auth/eu", headers=cabecalho).status_code == 401
    assert cliente.post(f"{url}/link-senha", headers=admin).status_code == 409
    assert cliente.patch(url, json={"ativo": True}, headers=admin).status_code == 200
    # A sessão antiga não volta; é preciso entrar de novo.
    assert cliente.get("/api/auth/eu", headers=cabecalho).status_code == 401
    entrar()


@pytest.mark.parametrize("mudanca", [{"ativo": False}, {"perfil": "participante"}])
def test_ultimo_administrador_e_protegido(cliente, admin, criar_conta, mudanca):
    eu = cliente.get("/api/auth/eu", headers=admin).json()["id"]
    outro = criar_conta()
    url = f"/api/participantes/{eu}"
    assert cliente.patch(url, json=mudanca, headers=admin).status_code == 409
    promover = {"perfil": "admin"}
    assert (
        cliente.patch(
            f"/api/participantes/{outro}", json=promover, headers=admin
        ).status_code
        == 200
    )
    assert cliente.patch(url, json=mudanca, headers=admin).status_code == 200


def test_link_de_senha_gerado_pelo_administrador(cliente, admin, criar_conta, entrar):
    ana = criar_conta()
    url = f"/api/participantes/{ana}/link-senha"
    antigo, novo = (
        cliente.post(url, headers=admin).json()["link"].split("#")[1] for _ in range(2)
    )

    def redefinir(token):
        dados = {"token": token, "senha_nova": "senha-nova-boa"}
        return cliente.post("/api/auth/senha/redefinir", json=dados).status_code

    assert redefinir(antigo) == 400  # gerar outro link invalida o anterior
    assert redefinir(novo) == 204
    entrar(senha="senha-nova-boa")


# Permissões

ABERTAS = {
    "/health",
    "/api/auth/login",
    "/api/auth/renovar",
    "/api/auth/sair",
    "/api/auth/cadastro",
    "/api/auth/senha/esqueci",
    "/api/auth/senha/redefinir",
    "/api/convites/consultar",
    "/api/eventos",
    "/api/sincronizacao",
    "/api/sincronizacao/executar",
    "/api/webhooks/goal-api",
}
ROTAS = [
    (metodo.upper(), caminho)
    for caminho, metodos in app.openapi()["paths"].items()
    for metodo in metodos
    if caminho not in ABERTAS
]

DE_ADMIN = {
    ("GET", "/api/auditoria"),
    ("PATCH", "/api/clubes/{clube_id}/zona"),
    ("GET", "/api/homologacao"),
    ("POST", "/api/homologacao"),
    ("POST", "/api/homologacao/reabrir"),
    ("GET", "/api/jogos/pendencias"),
    ("PUT", "/api/jogos/{jogo_id}/correcao"),
    ("POST", "/api/jogos/{jogo_id}/correcao/desfazer"),
    ("POST", "/api/jogos/{jogo_id}/correcao/previa"),
    ("GET", "/api/pagamentos"),
    ("POST", "/api/pagamentos/{usuario_id}/confirmar"),
    ("POST", "/api/pagamentos/{usuario_id}/recusar"),
    ("POST", "/api/pagamentos/{usuario_id}/desfazer"),
    ("PUT", "/api/regras"),
    ("PUT", "/api/regras/prazo-pagamento"),
    ("POST", "/api/regras/simular"),
}


def chamar(cliente, metodo, caminho, cabecalho=None):
    url = caminho.replace("{jogo_id}", "1").replace("{convite_id}", "1")
    url = url.replace("{usuario_id}", "1").replace("{clube_id}", "1")
    url = url.replace("{rodada}", "1")
    corpo = {} if metodo in ("POST", "PATCH") else None
    return cliente.request(metodo, url, json=corpo, headers=cabecalho).status_code


@pytest.mark.parametrize(("metodo", "caminho"), ROTAS)
def test_rota_nova_nasce_protegida(cliente, metodo, caminho):
    """Uma rota aberta de propósito precisa ser incluída em ABERTAS."""
    assert chamar(cliente, metodo, caminho) == 401


def test_participante_nao_acessa_rotas_de_administrador(cliente, criar_conta, entrar):
    criar_conta(perfil=Perfil.PARTICIPANTE)
    cabecalho = entrar()
    assert DE_ADMIN <= set(ROTAS)
    de_admin = DE_ADMIN | {
        r for r in ROTAS if r[1].startswith(("/api/convites", "/api/participantes"))
    }
    assert len(de_admin) == 22
    for metodo, caminho in de_admin:
        assert chamar(cliente, metodo, caminho, cabecalho) == 403
