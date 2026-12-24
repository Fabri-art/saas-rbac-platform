from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite+pysqlite:///./dev.db"
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "saas-rbac-platform"
    jwt_expire_minutes: int = 15
    cookie_name: str = "access_token"
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    frontend_origin: str = "http://localhost:5173"
    auth_rate_limit_max_attempts: int = 10
    auth_rate_limit_window_seconds: int = 900

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters long.")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
