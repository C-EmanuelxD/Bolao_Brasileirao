class ErroApi(Exception):
    """Erro de regra de negócio, convertido em resposta HTTP no main.py."""

    def __init__(
        self, status: int, mensagem: str, cabecalhos: dict[str, str] | None = None
    ) -> None:
        super().__init__(mensagem)
        self.status = status
        self.mensagem = mensagem
        self.cabecalhos = cabecalhos
