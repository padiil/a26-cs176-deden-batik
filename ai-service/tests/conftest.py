import os
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

os.environ["AI_SERVICE_KEY"] = "test-key"
# Empty values override any local .env, so tests never call the real Gemini API.
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_MODEL"] = ""

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

SPEC_PATH = Path(__file__).resolve().parents[2] / "docs" / "api" / "ai-service.openapi.yaml"


@pytest.fixture(scope="session")
def spec() -> dict:
    return yaml.safe_load(SPEC_PATH.read_text())


@pytest.fixture
def client() -> TestClient:
    get_settings.cache_clear()
    return TestClient(app)


@pytest.fixture
def auth() -> dict[str, str]:
    return {"X-API-Key": "test-key"}
