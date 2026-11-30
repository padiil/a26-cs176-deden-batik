from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.forecasting import Forecaster, get_forecaster
from app.schemas import Health

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=Health, summary="Liveness and model status")
def health(
    settings: Settings = Depends(get_settings),
    forecaster: Forecaster = Depends(get_forecaster),
) -> Health:
    return Health(
        status="ok",
        model_loaded=True,
        model_name=forecaster.info.name,
        model_version=forecaster.info.version,
        gemini_configured=bool(settings.gemini_api_key),
    )
