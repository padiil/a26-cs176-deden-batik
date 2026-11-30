from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (or a local .env file)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ai_service_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = ""
    gemini_timeout_seconds: float = 10.0
    model_path: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
