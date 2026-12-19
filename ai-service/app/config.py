from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (or a local .env file)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ai_service_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = ""
    gemini_timeout_seconds: float = 10.0
    # A rejected, failed or timed-out Gemini answer is retried before the template is used.
    # The total budget keeps all attempts under the back-end's 20 s wait for /summary.
    gemini_max_attempts: int = 3
    gemini_total_budget_seconds: float = 15.0
    # Thinking setting sent to Gemini: a number -> thinkingBudget (e.g. 0 = off), a word ->
    # thinkingLevel (e.g. low), empty -> model default. Models accept different ones.
    gemini_thinking: str = ""

    @property
    def gemini_configured(self) -> bool:
        """Gemini is used only when both the key and the model name are set."""
        return bool(self.gemini_api_key and self.gemini_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()
