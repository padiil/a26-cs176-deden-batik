from fastapi import APIRouter, Depends

from app.forecasting import Forecaster, get_forecaster, run_forecast
from app.schemas import ForecastRequest, ForecastResponse
from app.security import require_api_key

router = APIRouter(tags=["Forecast"], dependencies=[Depends(require_api_key)])


@router.post(
    "/forecast",
    response_model=ForecastResponse,
    summary="Forecast monthly quantity per series, 1-3 months ahead",
)
def forecast(req: ForecastRequest, forecaster: Forecaster = Depends(get_forecaster)) -> ForecastResponse:
    return ForecastResponse(
        model=forecaster.info,
        horizon=req.horizon,
        results=[run_forecast(forecaster, s, req.horizon) for s in req.series],
    )
