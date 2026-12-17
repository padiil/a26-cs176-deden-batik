"""Forecasting engine.

SKELETON: `StubForecaster` returns placeholder numbers so the back-end can integrate now.
TODO(Iqbal): replace with the trained GRU/LSTM model (load from MODEL_PATH at startup,
apply the same normalisation + 6-month windowing used in training, inverse-transform the
output, compute lower/upper with the method written in `interval_method`).
"""

import math
from typing import Protocol

from app.schemas import (
    MIN_MONTHS_REQUIRED,
    ForecastPoint,
    ModelInfo,
    SeriesInput,
    SeriesResult,
    month_from_index,
    month_index,
)


class Forecaster(Protocol):
    info: ModelInfo

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]: ...


class StubForecaster:
    """Placeholder: repeats the last observed month with a fixed ±20% band. Not a real model."""

    info = ModelInfo(name="stub", version="0.0.0", interval_method="stub_fixed_20pct")

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]:
        last = series.history[-1]
        start = month_index(last.month) + 1
        value = last.quantity
        return [
            ForecastPoint(
                month=month_from_index(start + step),
                value=value,
                lower=math.floor(value * 0.8),
                upper=math.ceil(value * 1.2),
            )
            for step in range(horizon)
        ]


def months_available(series: SeriesInput) -> int:
    """History length counted from the first month with orders (leading zeros ignored)."""
    for i, point in enumerate(series.history):
        if point.quantity > 0:
            return len(series.history) - i
    return 0


def run_forecast(forecaster: Forecaster, series: SeriesInput, horizon: int) -> SeriesResult:
    available = months_available(series)
    if available < MIN_MONTHS_REQUIRED:
        return SeriesResult(
            series_id=series.series_id,
            status="insufficient_data",
            months_available=available,
            forecast=[],
        )
    return SeriesResult(
        series_id=series.series_id,
        status="ok",
        months_available=available,
        forecast=forecaster.predict(series, horizon),
    )


def get_forecaster() -> Forecaster:
    return _FORECASTER


_FORECASTER: Forecaster = StubForecaster()
