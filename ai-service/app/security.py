import hmac
import logging

from fastapi import Depends
from fastapi.security import APIKeyHeader

from app.config import Settings, get_settings
from app.errors import AppError

logger = logging.getLogger(__name__)

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_api_key(
    api_key: str | None = Depends(_api_key_header),
    settings: Settings = Depends(get_settings),
) -> None:
    """Reject the request unless X-API-Key matches AI_SERVICE_KEY.

    Fails closed: if AI_SERVICE_KEY is not configured, every protected request is rejected.
    """
    expected = settings.ai_service_key
    if not expected:
        logger.error("AI_SERVICE_KEY is not set; rejecting protected request")
    if not expected or not api_key or not hmac.compare_digest(api_key.encode(), expected.encode()):
        raise AppError(401, "INVALID_API_KEY", "API key tidak valid.")
