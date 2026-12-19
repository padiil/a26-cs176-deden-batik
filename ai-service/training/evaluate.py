"""Rolling-origin comparison of the forecasting models (#14, api-notes §7 → Pembagian latih/uji).

For every series and every test origin t: fit on periods [0, t), predict period t (one step
ahead), compare with the actual value. Origins are the last `test_periods` periods, so the test
periods are never used for fitting the forecast they are scored on (time order, no shuffling).

Metrics, averaged over all series x origins, in pieces (lembar):
  MAE       mean absolute error
  RMSE      root mean squared error
  coverage  share of actuals inside [lower, upper] (target ~0.8 for a 10-90% band)

Run from ai-service/:  python training/evaluate.py [csv ...]
Default input: the dummy files from make_dummy.py. Real files use the same format (api-notes §7).
"""

from __future__ import annotations

import csv
import math
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.forecasting import (
    MA_WINDOW,
    SEASON_STEPS,
    Model,
    MovingAverageModel,
    NaiveModel,
    RidgeTimeModel,
    SeasonalNaiveModel,
)
from app.schemas import MIN_POINTS_REQUIRED, period_granularity

DATA_DIR = Path(__file__).with_name("data")
TEST_PERIODS = {"month": 3, "week": 4}  # api-notes §7
EXTENDED_TEST_PERIODS = {"month": 12, "week": 26}  # more test points, same method


def candidate_models(granularity: str) -> list[Model]:
    return [
        NaiveModel(),
        MovingAverageModel(MA_WINDOW[granularity]),
        SeasonalNaiveModel(SEASON_STEPS[granularity]),
        RidgeTimeModel(granularity, alpha=3.0, use_lags=False),
        RidgeTimeModel(granularity, alpha=1.0, use_lags=True),
        RidgeTimeModel(granularity, alpha=3.0, use_lags=True),
        RidgeTimeModel(granularity, alpha=10.0, use_lags=True),
    ]


def load_series(path: Path) -> dict[str, tuple[list[str], list[float]]]:
    """series_id -> (periods, quantities), sorted by period."""
    rows: dict[str, list[tuple[str, float]]] = defaultdict(list)
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rows[row["series_id"]].append((row["period"], float(row["quantity"])))
    return {sid: ([p for p, _ in sorted(r)], [q for _, q in sorted(r)]) for sid, r in rows.items()}


@dataclass
class Score:
    model: str
    granularity: str
    window: str
    n: int
    mae: float
    rmse: float
    coverage: float
    failures: int


def evaluate(
    series: dict[str, tuple[list[str], list[float]]],
    model: Model,
    test_periods: int,
    max_train: int | None = None,
) -> Score:
    """One-step rolling-origin score. `max_train` keeps only the most recent periods for fitting."""
    granularity = period_granularity(next(iter(series.values()))[0][0])
    errors, inside, failures = [], 0, 0
    for periods, values in series.values():
        for origin in range(len(values) - test_periods, len(values)):
            start = 0 if max_train is None else max(0, origin - max_train)
            train_p, train_v = periods[start:origin], values[start:origin]
            if len(train_v) < MIN_POINTS_REQUIRED[granularity]:
                continue
            try:
                pred = model.fit_predict(train_p, train_v, 1)[0]
            except (ValueError, ArithmeticError):
                failures += 1
                continue
            actual = values[origin]
            errors.append(actual - max(0.0, pred.value))
            inside += pred.lower <= actual <= pred.upper
    n = len(errors)
    window = "all history" if max_train is None else f"last {max_train}"
    if n == 0:
        return Score(model.name, granularity, window, 0, math.nan, math.nan, math.nan, failures)
    mae = sum(abs(e) for e in errors) / n
    rmse = math.sqrt(sum(e * e for e in errors) / n)
    return Score(model.name, granularity, window, n, mae, rmse, inside / n, failures)


def compare(path: Path, test_periods: int | None = None, max_train: int | None = None) -> list[Score]:
    series = load_series(path)
    granularity = period_granularity(next(iter(series.values()))[0][0])
    k = test_periods or TEST_PERIODS[granularity]
    return [evaluate(series, m, k, max_train) for m in candidate_models(granularity)]


def markdown(scores: list[Score]) -> str:
    lines = ["| Model | Granularity | Train window | n | MAE | RMSE | Coverage 10-90% | Fit failures |", "|---|---|---|---|---|---|---|---|"]
    best = min((s.mae for s in scores if s.n), default=None)
    for s in scores:
        name = f"**{s.model}**" if s.mae == best else s.model
        lines.append(
            f"| {name} | {s.granularity} | {s.window} | {s.n} | {s.mae:.1f} | {s.rmse:.1f} | {s.coverage:.0%} | {s.failures} |"
        )
    return "\n".join(lines)


def main(argv: list[str]) -> None:
    paths = [Path(a) for a in argv] or [DATA_DIR / "dummy_monthly_series.csv", DATA_DIR / "dummy_weekly_series.csv"]
    for path in paths:
        granularity = period_granularity(next(iter(load_series(path).values()))[0][0])
        short = 12 if granularity == "month" else 26
        print(f"\n## {path.name}: last {TEST_PERIODS[granularity]} periods as test (api-notes §7)\n")
        print(markdown(compare(path)))
        print(f"\n## {path.name}: last {EXTENDED_TEST_PERIODS[granularity]} periods as test\n")
        print(markdown(compare(path, EXTENDED_TEST_PERIODS[granularity])))
        print(f"\n## {path.name}: last {EXTENDED_TEST_PERIODS[granularity]} periods, fit on the last {short} only\n")
        print(markdown(compare(path, EXTENDED_TEST_PERIODS[granularity], max_train=short)))


if __name__ == "__main__":
    main(sys.argv[1:])
