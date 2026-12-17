from fastapi import APIRouter, Depends

from app.forecasting import Forecaster, get_forecaster, run_forecast
from app.schemas import ForecastRequest, ForecastResponse
from app.security import require_api_key

router = APIRouter(tags=["Forecast"], dependencies=[Depends(require_api_key)])


@router.post(
    "/forecast",
    response_model=ForecastResponse,
    summary="Fit the model on the given history and forecast each series (monthly or weekly)",
)
def forecast(req: ForecastRequest, forecaster: Forecaster = Depends(get_forecaster)) -> ForecastResponse:
    return ForecastResponse(
        model=forecaster.info,
        granularity=req.granularity,
        horizon=req.horizon,
        results=[run_forecast(forecaster, s, req.granularity, req.horizon) for s in req.series],
    )
