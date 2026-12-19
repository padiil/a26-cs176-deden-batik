"""Forecasting engine (#14).

The model is fitted on `series.history` inside every `/forecast` call (the back-end calls it after
each data change, so every refresh is a retrain; no weights file exists). Model comparison and the
reasons for the choice: ai-service/README.md → Model, and training/compare_models.ipynb.

Models (all small numpy code, so the Vercel bundle stays tiny):
- `NaiveModel`: repeat the last value. Baseline.
- `MovingAverageModel`: mean of the last `window` periods. Baseline.
- `SeasonalNaiveModel`: same period one year earlier. Baseline when a full year exists.
- `RidgeTimeModel`: ridge regression on log1p(quantity) with time features (trend, position in
  the year, seasonal calendar flags, optional lag/moving-average). Production model.

`ProductionForecaster` runs `RidgeTimeModel` and falls back to `NaiveModel` for a series whose fit
fails, so one bad series never breaks the response.
"""

from __future__ import annotations

import logging
import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Protocol

from app.schemas import (
    MIN_POINTS_REQUIRED,
    ForecastPoint,
    Granularity,
    ModelInfo,
    SeriesInput,
    SeriesResult,
    next_period,
    period_granularity,
    week_start,
)
from app.seasonal import add_months, load_events

try:
    import numpy as np
except ImportError:  # pragma: no cover - exercised only when the deploy lacks numpy
    np = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

YEAR_LENGTH: dict[str, float] = {"month": 12.0, "week": 365.25 / 7}
SEASON_STEPS: dict[str, int] = {"month": 12, "week": 52}
MA_WINDOW: dict[str, int] = {"month": 3, "week": 4}
INTERVAL_QUANTILES = (0.1, 0.9)
# Chosen in training/compare_models.ipynb: most robust across test windows and short histories.
PRODUCTION_ALPHA = 10.0


@dataclass(frozen=True)
class Interval:
    value: float
    lower: float
    upper: float


class Model(Protocol):
    name: str

    def fit_predict(self, periods: Sequence[str], values: Sequence[float], horizon: int) -> list[Interval]: ...


# ---------- shared helpers ----------


def period_bounds(period: str) -> tuple[date, date]:
    """First and last day covered by a period ('2026-06' or '2026-W24')."""
    if period_granularity(period) == "week":
        start = week_start(period)
        return start, start + timedelta(days=6)
    year, month = (int(x) for x in period.split("-"))
    start = date(year, month, 1)
    return start, add_months(start, 1) - timedelta(days=1)


def year_position(period: str) -> float:
    """0-based position inside the year: month - 1, or ISO week - 1."""
    if period_granularity(period) == "week":
        return float(int(period.split("-W")[1]) - 1)
    return float(int(period.split("-")[1]) - 1)


def season_names() -> list[str]:
    """Distinct event names in the seasonal calendar, in first-seen order."""
    return list(dict.fromkeys(e.name for e in load_events()))


def season_flags(period: str, names: Sequence[str]) -> list[float]:
    """1.0 for every calendar event (by name) that overlaps the period, else 0.0."""
    start, end = period_bounds(period)
    active = {e.name for e in load_events() if e.start <= end and e.end >= start}
    return [1.0 if name in active else 0.0 for name in names]


def residual_interval(point: float, residuals: Sequence[float], step: int) -> tuple[float, float]:
    """Band from the 10th-90th percentile of past errors, widened by sqrt(step) for later steps."""
    if len(residuals) >= 2:
        lo, hi = np.quantile(np.asarray(residuals, dtype=float), INTERVAL_QUANTILES)
    else:
        lo, hi = -0.2 * abs(point), 0.2 * abs(point)
    widen = math.sqrt(step)
    return point + min(lo, 0.0) * widen, point + max(hi, 0.0) * widen


def trim_leading_zeros(periods: Sequence[str], values: Sequence[float]) -> tuple[list[str], list[float]]:
    for i, v in enumerate(values):
        if v > 0:
            return list(periods[i:]), list(values[i:])
    return list(periods), list(values)


# ---------- baselines ----------


class NaiveModel:
    name = "naive"

    def fit_predict(self, periods: Sequence[str], values: Sequence[float], horizon: int) -> list[Interval]:
        y = np.asarray(values, dtype=float)
        residuals = np.diff(y)
        last = float(y[-1])
        out = []
        for step in range(1, horizon + 1):
            lower, upper = residual_interval(last, residuals, step)
            out.append(Interval(last, lower, upper))
        return out


class MovingAverageModel:
    def __init__(self, window: int) -> None:
        self.window = window
        self.name = f"moving-average-{window}"

    def fit_predict(self, periods: Sequence[str], values: Sequence[float], horizon: int) -> list[Interval]:
        y = np.asarray(values, dtype=float)
        w = min(self.window, len(y))
        mean = float(y[-w:].mean())
        residuals = [y[t] - y[t - w : t].mean() for t in range(w, len(y))]
        out = []
        for step in range(1, horizon + 1):
            lower, upper = residual_interval(mean, residuals, step)
            out.append(Interval(mean, lower, upper))
        return out


class SeasonalNaiveModel:
    """Value of the same period one season earlier. Needs at least one full season of history."""

    def __init__(self, season: int) -> None:
        self.season = season
        self.name = f"seasonal-naive-{season}"

    def fit_predict(self, periods: Sequence[str], values: Sequence[float], horizon: int) -> list[Interval]:
        y = np.asarray(values, dtype=float)
        s = self.season
        if len(y) < s:
            raise ValueError(f"needs {s} periods, got {len(y)}")
        residuals = y[s:] - y[:-s]
        out = []
        for step in range(1, horizon + 1):
            point = float(y[len(y) - s + (step - 1) % s])
            lower, upper = residual_interval(point, residuals, step)
            out.append(Interval(point, lower, upper))
        return out


# ---------- production model ----------


class RidgeTimeModel:
    """Ridge regression on z = log1p(quantity).

    Features per period t (api-notes §7 → Fitur waktu):
      trend          t / n, so the slope is comparable across series lengths
      sin, cos       position in the year (month or ISO week), one Fourier pair
      season flags   one 0/1 column per event in app/seasonal_events.csv overlapping the period
      lag_1, ma      previous z and the mean z of the last 3 months / 4 weeks (when use_lags)
    Columns are standardised; constant columns are dropped (e.g. a flag that never fires in a
    short history). Multi-step forecasts are recursive: predictions feed the next lag.
    Predictions are clipped to [0, max(z) + ln 2], i.e. at most double the largest value seen.
    """

    def __init__(self, granularity: Granularity, alpha: float = PRODUCTION_ALPHA, use_lags: bool = True) -> None:
        self.granularity = granularity
        self.alpha = alpha
        self.use_lags = use_lags
        lag_tag = "lags" if use_lags else "nolags"
        self.name = f"ridge-time-{lag_tag}-a{alpha:g}"
        self.last_fit: dict[str, object] = {}

    def _row(self, period: str, t: int, n: int, z_hist: Sequence[float], names: Sequence[str]) -> list[float]:
        angle = 2 * math.pi * year_position(period) / YEAR_LENGTH[self.granularity]
        row = [t / n, math.sin(angle), math.cos(angle), *season_flags(period, names)]
        if self.use_lags:
            w = MA_WINDOW[self.granularity]
            recent = z_hist[max(0, t - w) : t]
            row += [z_hist[t - 1], sum(recent) / len(recent)]
        return row

    def fit_predict(self, periods: Sequence[str], values: Sequence[float], horizon: int) -> list[Interval]:
        z = [math.log1p(v) for v in values]
        n = len(z)
        names = season_names()
        first = 1 if self.use_lags else 0
        if n - first < 3:
            raise ValueError("too few rows to fit")

        x = np.array([self._row(periods[t], t, n, z, names) for t in range(first, n)])
        y = np.array(z[first:])
        mean, std = x.mean(axis=0), x.std(axis=0)
        keep = std > 1e-9
        xs = (x[:, keep] - mean[keep]) / std[keep]
        y_mean = y.mean()
        k = xs.shape[1]
        coef = np.linalg.solve(xs.T @ xs + self.alpha * np.eye(k), xs.T @ (y - y_mean)) if k else np.zeros(0)
        fitted = xs @ coef + y_mean
        # In-sample errors are smaller than real forecast errors; inflate them by sqrt(rows / dof).
        dof = max(1, len(y) - k - 1)
        residuals = (y - fitted) * math.sqrt(len(y) / dof)
        if not np.all(np.isfinite(coef)):
            raise ValueError("non-finite coefficients")
        feature_names = ["trend", "year_sin", "year_cos", *[f"season:{n}" for n in names]]
        if self.use_lags:
            feature_names += ["lag_1", f"moving_average_{MA_WINDOW[self.granularity]}"]
        self.last_fit = {
            "model": self.name,
            "target": "log1p(quantity)",
            "alpha": self.alpha,
            "rows": len(y),
            "features": [f for f, used in zip(feature_names, keep) if used],
            "dropped_constant_features": [f for f, used in zip(feature_names, keep) if not used],
            "feature_mean": mean[keep].tolist(),
            "feature_std": std[keep].tolist(),
            "coefficients": coef.tolist(),
            "intercept": float(y_mean),
            "residual_q10_q90": np.quantile(residuals, INTERVAL_QUANTILES).tolist(),
        }

        z_cap = max(z) + math.log(2)
        z_ext = list(z)
        period = periods[-1]
        out = []
        for step in range(1, horizon + 1):
            period = next_period(period)
            t = n + step - 1
            row = np.array(self._row(period, t, n, z_ext, names))
            zhat = float(((row[keep] - mean[keep]) / std[keep]) @ coef + y_mean) if k else float(y_mean)
            zhat = min(max(zhat, 0.0), z_cap)
            z_ext.append(zhat)
            z_lo, z_hi = residual_interval(zhat, residuals, step)
            out.append(Interval(math.expm1(zhat), math.expm1(max(z_lo, 0.0)), math.expm1(min(z_hi, z_cap))))
        return out


# ---------- service wiring ----------


class Forecaster(Protocol):
    info: ModelInfo

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]: ...


def to_points(last_period: str, intervals: Sequence[Interval]) -> list[ForecastPoint]:
    """Round to whole pieces, keep 0 <= lower <= value <= upper."""
    points = []
    for step, iv in enumerate(intervals, start=1):
        value = max(0, round(iv.value))
        lower = min(value, max(0, math.floor(iv.lower)))
        upper = max(value, math.ceil(iv.upper))
        points.append(ForecastPoint(period=next_period(last_period, step), value=value, lower=lower, upper=upper))
    return points


class ProductionForecaster:
    """RidgeTimeModel per series; NaiveModel when the fit fails for that series."""

    info = ModelInfo(name="ridge-time-features", version="1.0.0", interval_method="residual_q10_q90_dof_sqrt_h")

    def predict(self, series: SeriesInput, horizon: int) -> list[ForecastPoint]:
        periods = [p.period for p in series.history]
        values = [float(p.quantity) for p in series.history]
        periods, values = trim_leading_zeros(periods, values)
        granularity = period_granularity(periods[-1])
        try:
            intervals = RidgeTimeModel(granularity).fit_predict(periods, values, horizon)
        except (ValueError, ArithmeticError, np.linalg.LinAlgError) as exc:
            logger.warning("Ridge fit failed for %s (%s); using naive baseline", series.series_id, exc)
            intervals = NaiveModel().fit_predict(periods, values, horizon)
        return to_points(periods[-1], intervals)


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


_FORECASTER: Forecaster | None = ProductionForecaster() if np is not None else None
if _FORECASTER is None:  # pragma: no cover
    logger.error("numpy failed to import; /forecast will answer 503 MODEL_NOT_LOADED")


def get_loaded_forecaster() -> Forecaster | None:
    """For /health: None when the model dependencies failed to import."""
    return _FORECASTER


def get_forecaster() -> Forecaster:
    """For /forecast: raises 503 MODEL_NOT_LOADED when the model is unavailable."""
    if _FORECASTER is None:
        from app.errors import AppError

        raise AppError(503, "MODEL_NOT_LOADED", "Model prediksi belum siap. Coba lagi beberapa saat lagi.")
    return _FORECASTER
