"""Centralised, validated configuration (12-factor: everything from the environment)."""

from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"  # development | production | test
    database_url: str = "sqlite:///./inventory.db"
    log_level: str = "INFO"
    log_json: bool = False

    # Comma-separated list of allowed browser origins. Never "*" in production.
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # If set, every write endpoint (POST/PUT/DELETE) requires `X-API-Key: <value>`.
    api_key: str | None = None

    # Per-client-IP request limit (in-memory, per process). 0 disables it.
    rate_limit_per_minute: int = 120

    default_page_size: int = 50
    max_page_size: int = 200

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, v):
        if isinstance(v, str):
            return [o.strip() for o in v.split(",") if o.strip()]
        return v

    @field_validator("api_key", mode="before")
    @classmethod
    def _blank_key_is_none(cls, v):
        return v or None

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    def validate_for_runtime(self) -> None:
        """Fail fast on unsafe production configuration."""
        if self.is_production and "*" in self.cors_origins:
            raise RuntimeError("CORS_ORIGINS must not contain '*' in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
