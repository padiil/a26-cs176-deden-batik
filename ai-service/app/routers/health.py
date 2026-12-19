from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.forecasting import Forecaster, get_loaded_forecaster
from app.schemas import Health

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=Health, summary="Liveness and model status")
def health(
    settings: Settings = Depends(get_settings),
    forecaster: Forecaster | None = Depends(get_loaded_forecaster),
) -> Health:
    return Health(
        status="ok" if forecaster else "degraded",
        model_loaded=forecaster is not None,
        model_name=forecaster.info.name if forecaster else None,
        model_version=forecaster.info.version if forecaster else None,
        gemini_configured=settings.gemini_configured,
    )
