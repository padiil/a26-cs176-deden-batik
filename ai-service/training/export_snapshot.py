"""Export an example fit of the production model, for the Dicoding submission (#30).

The service refits the model on every /forecast call, so there is no single trained weights
file. This snapshot is the production model fitted on the DUMMY series (one JSON entry per series
and granularity: features, scaling, coefficients, residual band, next forecasts), together with
the code that produces it. It documents what the model learns; it is not loaded by the service.

Run from ai-service/:  python training/export_snapshot.py  ->  training/model_snapshot/
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "training")]

from evaluate import load_series

from app.forecasting import ProductionForecaster, RidgeTimeModel
from app.schemas import MAX_HORIZON, period_granularity

OUT = Path(__file__).with_name("model_snapshot")


def main() -> None:
    OUT.mkdir(exist_ok=True)
    snapshot = {
        "model": ProductionForecaster.info.model_dump(),
        "data": "DUMMY series from training/make_dummy.py (pipeline test, not real sales)",
        "note": "The service refits this model on every /forecast call from the real history it receives.",
        "fits": [],
    }
    for name in ("dummy_monthly_series.csv", "dummy_weekly_series.csv"):
        for series_id, (periods, values) in load_series(ROOT / "training" / "data" / name).items():
            granularity = period_granularity(periods[0])
            model = RidgeTimeModel(granularity)
            forecast = model.fit_predict(periods, values, MAX_HORIZON[granularity])
            snapshot["fits"].append(
                {
                    "series_id": series_id,
                    "granularity": granularity,
                    "history": f"{periods[0]}..{periods[-1]}",
                    **model.last_fit,
                    "next_forecast": [{"value": round(f.value), "lower": round(f.lower), "upper": round(f.upper)} for f in forecast],
                }
            )
    (OUT / "ridge_time_features_example_fit.json").write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n")
    for src in ("app/forecasting.py", "app/seasonal_events.csv", "training/compare_models.ipynb", "training/forecast_example.png"):
        shutil.copy(ROOT / src, OUT / Path(src).name)
    print(f"{len(snapshot['fits'])} fits -> {OUT}")


if __name__ == "__main__":
    main()
