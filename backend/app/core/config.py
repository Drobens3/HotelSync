"""Application configuration loaded from environment variables.

All secrets come from the environment. Nothing sensitive has a usable default in
production: `validate_production()` refuses to start with development defaults.
"""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-insecure-secret-change-me-0123456789abcdef"  # noqa: S105 (development-only placeholder)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    app_name: str = "HotelSync"
    api_prefix: str = "/api/v1"

    # Database. DATABASE_URL is the *application* role, which is subject to
    # PostgreSQL row-level security. DATABASE_ADMIN_URL is the schema owner used
    # for migrations and seeding only; it is never used to serve requests.
    database_url: str = "postgresql+psycopg://hotelsync_app:hotelsync_app@localhost:5432/hotelsync"
    database_admin_url: str = "postgresql+psycopg://hotelsync:hotelsync@localhost:5432/hotelsync"
    database_app_role: str = "hotelsync_app"

    redis_url: str | None = "redis://localhost:6379/0"

    secret_key: str = DEV_SECRET
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 14
    email_token_ttl_hours: int = 24
    password_reset_ttl_minutes: int = 60
    cookie_secure: bool = False
    cookie_domain: str | None = None

    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    frontend_url: str = "http://localhost:3000"

    rate_limit_auth_per_minute: int = 10
    rate_limit_default_per_minute: int = 300

    # AI provider configuration (agents are implemented from Phase 3 on).
    ai_provider: Literal["anthropic", "simulation"] = "simulation"
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-sonnet-5-5"

    # Email delivery. "console" stores mail in the email_outbox table and logs it.
    email_backend: Literal["console", "smtp"] = "console"
    email_from: str = "HotelSync <no-reply@hotelsync.local>"

    @property
    def is_production(self) -> bool:
        return self.environment in ("production", "staging")

    def validate_production(self) -> None:
        if not self.is_production:
            return
        problems = []
        if self.secret_key == DEV_SECRET or len(self.secret_key) < 32:
            problems.append("SECRET_KEY must be set to a random value of at least 32 characters")
        if not self.cookie_secure:
            problems.append("COOKIE_SECURE must be true")
        if problems:
            raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))


@lru_cache
def get_settings() -> Settings:
    return Settings()
