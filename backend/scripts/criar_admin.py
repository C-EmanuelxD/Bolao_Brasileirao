"""Cria um administrador no banco do DATABASE_URL. Uso: python -m scripts.criar_admin"""

import sys
from getpass import getpass

from pydantic import BaseModel, ValidationError

from app.core.database import obter_fabrica
from app.core.tempo import agora_utc
from app.modules.auth import repository, service
from app.modules.auth.models import Perfil
from app.modules.auth.schemas import Email, Nome, SenhaNova


class Dados(BaseModel):
    nome: Nome
    email: Email
    senha: SenhaNova


def main() -> int:
    nome, email = input("Nome: "), input("E-mail: ").strip()
    senha = getpass("Senha (mínimo de 8 caracteres, não aparece ao digitar): ")
    if senha != getpass("Repita a senha: "):
        print("As senhas são diferentes. Nada foi criado.")
        return 1
    try:
        dados = Dados(nome=nome, email=email, senha=senha)
    except ValidationError as erro:
        campos = ", ".join(str(e["loc"][0]) for e in erro.errors())
        print(f"Confira: {campos}. Nada foi criado.")
        return 1

    with obter_fabrica()() as sessao:
        if repository.usuario_por_email(sessao, dados.email):
            print("Já existe uma conta com este e-mail. Nada foi criado.")
            return 1
        service.criar_usuario(
            sessao, dados.nome, dados.email, dados.senha, Perfil.ADMIN, agora_utc()
        )
        sessao.commit()
    print(f"Administrador {dados.email} criado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
