from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str = f"sqlite:///{ROOT}/hackcheck.db"
    site_url: str = "http://localhost:5173"
    secure_cookies: bool = False
    recheck_hours: float = 6
    browser_enabled: bool = True
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""
    # Set to true only behind a host that overwrites X-Forwarded-For, as Vercel does.
    trust_proxy: bool = False
    cron_secret: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    vercel: bool = False        # Vercel sets VERCEL=1
    vercel_host: str = Field("", validation_alias="VERCEL_PROJECT_PRODUCTION_URL")

    @model_validator(mode="after")
    def for_host(self):
        self.database_url = self.database_url.replace("postgres://", "postgresql://", 1)
        self.database_url = self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        if self.vercel:
            if self.database_url.startswith("sqlite"):
                raise ValueError("DATABASE_URL is missing. Connect a Postgres database to the Vercel project.")
            # Copies of the app start and stop as needed, so a timer or a browser can't live here.
            self.recheck_hours, self.browser_enabled = 0, False
            self.trust_proxy = self.secure_cookies = True
            if self.vercel_host and "site_url" not in self.model_fields_set:
                self.site_url = "https://" + self.vercel_host
        return self


settings = Settings()
