"""Forecasting models (#14): production model, baselines, fallback, degraded mode, evaluation split."""

import csv
import sys
from pathlib import Path

import pytest

from app import forecasting
from app.forecasting import (
    Interval,
    MovingAverageModel,
    NaiveModel,
    ProductionForecaster,
    RidgeTimeModel,
    SeasonalNaiveModel,
    period_bounds,
    season_flags,
    to_points,
)
from app.schemas import SeriesInput
from tests.test_contract import assert_matches_spec, example, weekly_history

TRAINING = Path(__file__).resolve().parents[1] / "training"
sys.path.insert(0, str(TRAINING))
import evaluate

DUMMY_MONTHLY = TRAINING / "data" / "dummy_monthly_series.csv"


def dummy_total() -> tuple[list[str], list[float]]:
    with DUMMY_MONTHLY.open(newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["series_id"] == "total"]
    return [r["period"] for r in rows], [float(r["quantity"]) for r in rows]


def series_input(series_id: str, periods: list[str], values: list[float]) -> SeriesInput:
    return SeriesInput(series_id=series_id, history=[{"period": p, "quantity": int(v)} for p, v in zip(periods, values)])


def test_period_bounds_month_and_week():
    assert [d.isoformat() for d in period_bounds("2026-02")] == ["2026-02-01", "2026-02-28"]
    assert [d.isoformat() for d in period_bounds("2026-W24")] == ["2026-06-08", "2026-06-14"]


def test_season_flags_follow_the_calendar():
    names = ["Tahun ajaran baru", "Hari Batik Nasional", "Akhir tahun"]
    assert season_flags("2026-07", names) == [1.0, 0.0, 0.0]
    assert season_flags("2026-10", names) == [0.0, 1.0, 0.0]
    assert season_flags("2026-W40", names) == [0.0, 1.0, 0.0]  # 28 Sep - 4 Oct contains 2 Oct
    assert season_flags("2026-03", names) == [0.0, 0.0, 0.0]


def test_production_forecast_on_dummy_is_sane():
    periods, values = dummy_total()
    points = ProductionForecaster().predict(series_input("total", periods, values), 3)
    assert [p.period for p in points] == ["2026-06", "2026-07", "2026-08"]
    recent = values[-12:]
    for p in points:
        assert 0 <= p.lower <= p.value <= p.upper
        assert min(recent) * 0.5 <= p.value <= max(values) * 2


def test_ridge_sees_the_july_lift():
    """Dummy July is lifted 1.5x; the model fitted until June must predict July above June."""
    periods, values = dummy_total()
    cut = periods.index("2025-07")
    out = RidgeTimeModel("month").fit_predict(periods[:cut], values[:cut], 1)
    assert out[0].value > values[cut - 1]


def test_prediction_is_capped_at_twice_the_largest_value():
    periods = [f"2025-{m:02d}" for m in range(1, 13)]
    values = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048]
    out = RidgeTimeModel("month", use_lags=True).fit_predict(periods, values, 3)
    assert all(iv.value <= 4097.001 and iv.upper <= 4097.001 for iv in out)  # expm1(log1p(max) + ln 2) = 2*max + 1


def test_fallback_to_naive_when_the_fit_fails(monkeypatch):
    def boom(self, periods, values, horizon):
        raise ValueError("singular")

    monkeypatch.setattr(RidgeTimeModel, "fit_predict", boom)
    periods = [f"2025-{m:02d}" for m in range(1, 8)]
    points = ProductionForecaster().predict(series_input("ondel", periods, [3, 5, 4, 6, 5, 7, 9]), 2)
    assert [p.value for p in points] == [9, 9]


def test_constant_history_gives_constant_forecast():
    points = ProductionForecaster().predict(series_input("total", [f"2025-{m:02d}" for m in range(1, 7)], [5] * 6), 3)
    assert [(p.value, p.lower, p.upper) for p in points] == [(5, 5, 5)] * 3


def test_baselines():
    periods = [f"2024-{m:02d}" for m in range(1, 13)] + ["2025-01", "2025-02"]
    values = [float(v) for v in range(1, 15)]
    assert NaiveModel().fit_predict(periods, values, 1)[0].value == 14
    assert MovingAverageModel(3).fit_predict(periods, values, 1)[0].value == 13
    assert [iv.value for iv in SeasonalNaiveModel(12).fit_predict(periods, values, 2)] == [3, 4]
    with pytest.raises(ValueError):
        SeasonalNaiveModel(12).fit_predict(periods[:6], values[:6], 1)


def test_to_points_rounds_and_orders():
    points = to_points("2026-W52", [Interval(4.6, 5.2, 4.1), Interval(-1.0, -3.0, 0.4)])
    assert [(p.period, p.value, p.lower, p.upper) for p in points] == [("2026-W53", 5, 5, 5), ("2027-W01", 0, 0, 1)]


def test_weekly_dummy_shape_forecast(client, auth, spec):
    quantities = [40, 55, 38, 61, 47, 52, 70, 44, 58, 49, 63, 51, 57, 66]
    req = {"granularity": "week", "horizon": 4, "series": [{"series_id": "total", "history": weekly_history("2026-W10", quantities)}]}
    res = client.post("/forecast", json=req, headers=auth)
    assert res.status_code == 200
    assert_matches_spec(spec, "/forecast", "post", 200, res.json())
    assert res.json()["model"]["name"] == "ridge-time-features"


def test_health_and_forecast_when_model_not_loaded(client, auth, spec, monkeypatch):
    monkeypatch.setattr(forecasting, "_FORECASTER", None)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "degraded" and body["model_loaded"] is False and body["model_name"] is None
    assert_matches_spec(spec, "/health", "get", 200, body)

    res = client.post("/forecast", json=example(spec, "/forecast"), headers=auth)
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "MODEL_NOT_LOADED"


def test_rolling_origin_never_fits_on_the_test_period():
    seen: list[int] = []

    class Spy:
        name = "spy"

        def fit_predict(self, periods, values, horizon):
            seen.append(len(values))
            return [Interval(values[-1], values[-1], values[-1])]

    data = {"total": ([f"2025-{m:02d}" for m in range(1, 13)], [float(v) for v in range(12)])}
    score = evaluate.evaluate(data, Spy(), test_periods=3)
    assert seen == [9, 10, 11]
    assert score.n == 3 and score.mae == 1.0

