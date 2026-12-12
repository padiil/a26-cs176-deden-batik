"""Forecasting engine.

SKELETON: `StubForecaster` returns placeholder numbers so the back-end can integrate now.
TODO(Iqbal, #14): replace it with the model chosen in the notebook comparison (simple models first,
time features from api-notes §7). The model is **fitted on `series.history` inside `predict`** on
every call: the back-end calls /forecast after every data change, so this is the auto-retrain.
Compute lower/upper with the method written in `interval_method`.
"""

import math
from typing import Protocol

from app.schemas import (
    MIN_POINTS_REQUIRED,
    ForecastPoint,
    Granularity,
    ModelInfo,
    SeriesInput,
    SeriesResult,
    next_period,
)


class Forecaster(Protocol):
    info: ModelInfo

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]: ...


class StubForecaster:
    """Placeholder: repeats the last observed period with a fixed ±20% band. Not a real model."""

    info = ModelInfo(name="stub", version="0.0.0", interval_method="stub_fixed_20pct")

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]:
        last = series.history[-1]
        value = last.quantity
        return [
            ForecastPoint(
                period=next_period(last.period, step + 1),
                value=value,
                lower=math.floor(value * 0.8),
                upper=math.ceil(value * 1.2),
            )
            for step in range(horizon)
        ]


def points_available(series: SeriesInput) -> int:
    """History length counted from the first period with orders (leading zeros ignored)."""
    for i, point in enumerate(series.history):
        if point.quantity > 0:
            return len(series.history) - i
    return 0


def run_forecast(forecaster: Forecaster, series: SeriesInput, granularity: Granularity, horizon: int) -> SeriesResult:
    available = points_available(series)
    required = MIN_POINTS_REQUIRED[granularity]
    if available < required:
        return SeriesResult(
            series_id=series.series_id,
            status="insufficient_data",
            points_available=available,
            min_points_required=required,
            forecast=[],
        )
    return SeriesResult(
        series_id=series.series_id,
        status="ok",
        points_available=available,
        min_points_required=required,
        forecast=forecaster.predict(series, horizon),
    )


def get_forecaster() -> Forecaster:
    return _FORECASTER


_FORECASTER: Forecaster = StubForecaster()
