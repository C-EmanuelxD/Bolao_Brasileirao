from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""

    api_key_goal: str = ""
    goal_api_url: str = "https://api.goal-api.com/v1"
    goal_liga_id: str = "cmr77dvww00bfrx061thkr8z4"
    goal_webhook_secret: str = ""
    # Como a Goal API escreve: "2027" ou, em ligas europeias, "2026/2027".
    temporada: str = "2027"

    agendador_token: str = ""
    # Endereços do front-end, separados por vírgula.
    cors_origins: str = "http://localhost:5173"

    jwt_segredo: str = ""
    # Endereço do site, usado nos links de convite e de nova senha.
    front_url: str = "http://localhost:5173"
    # Use false apenas no desenvolvimento local, sem HTTPS.
    cookie_seguro: bool = True

    brevo_api_key: str = ""
    email_remetente: str = ""

    @field_validator("database_url")
    @classmethod
    def usar_psycopg(cls, url: str) -> str:
        """Supabase e Neon fornecem a URL sem indicar o driver do SQLAlchemy."""
        for prefixo in ("postgres://", "postgresql://"):
            if url.startswith(prefixo):
                return "postgresql+psycopg://" + url.removeprefix(prefixo)
        return url

    @field_validator("cors_origins")
    @classmethod
    def recusar_curinga(cls, origens: str) -> str:
        if "*" in origens:
            raise ValueError("Liste os endereços: o login usa cookie e não aceita '*'")
        return origens

    @property
    def url_front(self) -> str:
        return self.front_url.rstrip("/")

    @property
    def lista_cors(self) -> list[str]:
        return [
            o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()
        ]


settings = Settings()
