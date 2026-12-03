"""Application configuration.

All secrets come from the environment. The app refuses to boot in
production with the placeholder JWT secret.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PLACEHOLDER_SECRET = "dev-only-insecure-secret-change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    # --- app ---
    app_name: str = "Aegis Vault API"
    environment: str = "development"  # development | staging | production
    debug: bool = False
    api_prefix: str = "/api"

    # --- database ---
    database_url: str = "postgresql+psycopg2://aegis:aegis@localhost:5432/aegis_vault"
    database_echo: bool = False
    auto_create_tables: bool = False  # migrations are the source of truth in production
    # Postgres schema that holds this app's tables. Empty = the connection's
    # default (usually public). Set it to run alongside other apps in the same
    # database — e.g. DATABASE_SCHEMA=aegis on a shared Supabase project.
    database_schema: str = ""
    # "default" pools connections; "null" opens one per request (serverless).
    # Auto-switches to "null" when running on Vercel.
    database_pool_mode: str = "default"

    # --- auth ---
    jwt_secret: str = PLACEHOLDER_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    # A rotated token presented again within this window is treated as a benign
    # race (the tab unloaded mid-refresh) instead of a stolen-token replay.
    refresh_grace_seconds: int = 15
    refresh_cookie_name: str = "aegis_refresh"
    cookie_secure: bool = True
    cookie_samesite: str = "strict"
    cookie_domain: str | None = None

    # --- email verification / recovery ---
    verification_token_hours: int = 24
    reset_token_minutes: int = 30
    # When true, verification + reset tokens are returned in the API response
    # instead of being emailed. NEVER enable in production.
    dev_mode: bool = True
    frontend_url: str = "http://localhost:5173"

    # --- hardening ---
    max_failed_logins: int = 5
    lockout_minutes: int = 15
    auth_rate_limit: int = 30  # requests per window per IP on /auth/*
    auth_rate_window_seconds: int = 60
    global_rate_limit: int = 300
    global_rate_window_seconds: int = 60

    # --- cors ---
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @field_validator("jwt_secret")
    @classmethod
    def _reject_placeholder_in_prod(cls, v: str, info) -> str:
        # `info.data` holds already-validated fields; environment may not be set yet.
        env = (info.data.get("environment") or "development").lower()
        if env == "production" and (v == PLACEHOLDER_SECRET or len(v) < 32):
            raise ValueError(
                "JWT_SECRET must be set to a random value of at least 32 characters in production"
            )
        return v

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
