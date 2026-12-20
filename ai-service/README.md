# AI Service — Deden Batik (A26-CS176)

FastAPI service that forecasts order quantity per batik motif, per month (1–3 months ahead) or per week (1–4 weeks ahead), and turns dashboard numbers into a one-paragraph insight summary with up to 3 recommendations. Called only by the Express back-end.

> **Which model the app uses (20 Dec 2026):** the deployed Deden Batik app takes its **forecast** from the LSTM service [`iqbal-mn694/ml-service-batik`](https://github.com/iqbal-mn694/ml-service-batik) (model comparison, preprocessing and sources are in its README) and its **insight summary** from `/summary` in this service (`https://a26-cs176-ai.vercel.app`). The ridge `/forecast` below was the team's earlier candidate; it stays deployed and tested, but the app back-end does not call it.

> **Status:** both endpoints implemented and deployed.
> - `/forecast` (#14): ridge regression with time features, refitted on every call; compared with 3 baselines in [`training/compare_models.ipynb`](training/compare_models.ipynb). Metrics so far are on **dummy** data (real data: one week). See [Model](#model).
> - `/summary` (#15): Gemini rewrites the template summary and the rule-based recommendations, with a number check and template fallback.
> - The seasonal calendar in `app/seasonal_events.csv` is a provisional copy (fixed-date seasons only) until #17 delivers the DS file with Ramadan/Idul Fitri.

## Problem

- **Users:** the admin of Galeri Batik Tasik Deden (and the owner, who reads the summaries).
- **Before this solution:** every order is written by hand in a book. Which motifs sell most, where customers come from, and what next month might look like all depend on the admin's memory.
- **What the model does:** learns demand per motif from the real order history (refitted on every call, so it always includes the newest orders) and estimates the next 1–3 months or 1–4 weeks with a range, so the admin can plan instead of guessing.

## Contract

- [`../docs/api/ai-service.openapi.yaml`](../docs/api/ai-service.openapi.yaml) — request/response shapes and error codes
- [`../docs/api/api-notes.md`](../docs/api/api-notes.md) — forecast rules (§5), summary rules and fallbacks (§6)

`tests/test_contract.py` validates every response against the OpenAPI file. If you change a Pydantic model, change the YAML in the same PR.

## Run locally

Python 3.12. On Windows, run these in **Git Bash** (see [`../CONTRIBUTING.md`](../CONTRIBUTING.md)). Team onboarding for the AI side: [`../docs/onboarding-ds-ai.md`](../docs/onboarding-ds-ai.md#3-ai-iqbal).

```bash
cd ai-service
py -3.12 -m venv .venv                       # Linux/Mac: python3.12 -m venv .venv
source .venv/Scripts/activate                # Linux/Mac: source .venv/bin/activate
python -m pip install -r requirements-dev.txt
cp .env.example .env                         # local: AI_SERVICE_KEY=dev-local (any value)
python -m uvicorn app.main:app --reload
```

- Swagger UI: http://localhost:8000/docs
- Health: `curl localhost:8000/health`
- Protected endpoints need `-H "X-API-Key: <AI_SERVICE_KEY>"`.

Tests:

```bash
python -m pytest -q        # from ai-service/, venv active
```

## Environment

| Variable | Required | Notes |
|---|---|---|
| `AI_SERVICE_KEY` | yes | Shared secret with the back-end. If empty, every protected request is rejected (fails closed). |
| `GEMINI_API_KEY` | no | Without it (or without `GEMINI_MODEL`), summaries use the template. |
| `GEMINI_MODEL` | no | Gemini model name, e.g. a current Flash model from Google AI Studio; never hardcode it. |
| `GEMINI_TIMEOUT_SECONDS` | no | Default 10. Per attempt. |
| `GEMINI_MAX_ATTEMPTS` | no | Default 3. A rejected, failed or timed-out answer is tried again; a quota error is not. |
| `GEMINI_TOTAL_BUDGET_SECONDS` | no | Default 15. All attempts together; keeps `/summary` under the back-end's 20 s wait. |
| `GEMINI_THINKING` | no | Number = `thinkingBudget` (`0` = off), word = `thinkingLevel` (`low`, `minimal`), empty = model default. Models accept different ones; a rejected value shows up as `GEMINI_ERROR` (HTTP 400) in the logs. |

## Layout

```
app/
  main.py          FastAPI app, routers, error handlers (no CORS on purpose)
  config.py        env settings
  errors.py        error envelope {success:false, error:{code,message,details}}
  security.py      X-API-Key check (constant-time, fails closed)
  schemas.py       Pydantic models = ai-service.openapi.yaml
  forecasting.py   models (naive, moving average, seasonal naive, ridge + time features), fit + predict per request
  summary.py       direction rule, template summary, recommendation rules, Gemini prompt + number check
  gemini.py        Gemini REST call (httpx); maps timeout/429/errors to fallback_reason
  seasonal.py      reads seasonal_events.csv (copy of the DS calendar) for recommendation rule 1
  routers/         health.py, forecast.py, summary.py
tests/
  test_contract.py, test_summary_gemini.py, test_forecasting.py
training/          not deployed (.vercelignore)
  make_dummy.py    DUMMY series for pipeline tests (pattern from the real notes)
  evaluate.py      rolling-origin comparison, MAE/RMSE/coverage
  export_snapshot.py  example fit for the Drive upload (#30)
  compare_models.ipynb, forecast_example.png, requirements-train.txt
```

## Deploy (Vercel, Python runtime)

Vercel detects `app/main.py` as the FastAPI entrypoint and installs `requirements.txt`. See [`../docs/deploy.md`](../docs/deploy.md) → layanan AI.

- Project root directory: `ai-service`
- `vercel.json`: function timeout (30 s). `.python-version`: Python 3.12. `.vercelignore`: keeps tests, training code and the venv out of the bundle.
- Env: `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
- Bundle limit is 500 MB. Keep runtime dependencies small (e.g. `numpy`, `pandas`, `scikit-learn` or `statsmodels`); do **not** add `tensorflow` to `requirements.txt`.
- Vercel Hobby only auto-deploys commits authored by the project owner (Fadhil). After merging someone else's PR here, Fadhil triggers the deploy. See [`../CONTRIBUTING.md`](../CONTRIBUTING.md) section 6 and issue #22.
- The `Dockerfile` is kept for local runs or a container host.

## Summary (`/summary`)

Rules: api-notes §6. How it works:

1. `direction` per forecast is computed in code (±5%).
2. The template summary and the recommendations (rules 1–4) are always built first. Rule 1 uses `app/seasonal_events.csv`: the first season that starts within 3 months after `period.to`.
3. If `GEMINI_API_KEY` and `GEMINI_MODEL` are set and the period has orders, Gemini gets the facts (Indonesian keys, numbers pre-formatted, e.g. `16,8%`, `240–380 potong`), the draft recommendations and one few-shot example, and returns JSON `{summary, recommendations}`.
4. The output is checked: every number must appear in the request, in the template texts (e.g. `minggu 29 Juni 2026`), as a share in percent (`16,8%` or `17%`), or as a date of the chosen season; same number of recommendations, each ≤ 200 characters; summary ≤ 130 words. Data that is not `real` → the dummy note is appended if Gemini left it out.
5. A failed attempt (`GEMINI_OUTPUT_REJECTED`, `GEMINI_TIMEOUT`, `GEMINI_ERROR`) is retried up to `GEMINI_MAX_ATTEMPTS` times within `GEMINI_TOTAL_BUDGET_SECONDS`; no new attempt starts with less than 2 s left. A 429 is not retried.
6. Failure after the retries → template, HTTP 200: timeout → `GEMINI_TIMEOUT`, 429 → `GEMINI_QUOTA_EXCEEDED`, other HTTP/network/blocked → `GEMINI_ERROR`, check failed or not JSON → `GEMINI_OUTPUT_REJECTED`. The reason is logged.

Tests (`tests/test_summary_gemini.py`) replace the Gemini API with `httpx.MockTransport`; they never call the network.

Real-API check, 16 Dec 2026, free tier, the OpenAPI example request:

| `GEMINI_MODEL` | `GEMINI_THINKING` | Result |
|---|---|---|
| `gemini-3.1-flash-lite` | `0` | **8/8 Gemini**, 1.1–9.9 s. Used in production |
| `gemini-3.1-flash-lite` | empty / `low` | slower; some timeouts |
| `gemini-3.8-flash` | empty / `0` | ≥ 10 s → `GEMINI_TIMEOUT` |
| `gemini-3.5-flash` | any | 503 (high demand) at test time |
| `gemini-3.5-flash-lite` | `0` | 400: needs `low` instead of a budget |
| `gemini-2.5-flash` | any | 404: not available to new API keys |

Before the prompt said that the few-shot example is another shop, the model sometimes copied its range (`290–430`); the number check caught it every time (`GEMINI_OUTPUT_REJECTED`).

## Model

Decisions from the DS mentoring session (12 Dec 2026), details in [api-notes §5 and §7](../docs/api/api-notes.md):

- **Real data only.** The back-end sends real orders only; dummy data is for testing the pipeline, never for the production forecast or the final metrics.
- **Retrain on every call.** `/forecast` fits the model on the `history` in the request and then predicts. No weights file is stored or deployed; every refresh after new orders is a retrain.
- **Simple models first.** Baseline vs. a statistical or regression model with time features. Deep learning only if the data is large enough and it wins.
- **Weekly and monthly.** Minimum history: 6 months or 12 weeks (`min_points_required`).

### Files

| File | Committed? | What |
|---|---|---|
| `app/forecasting.py` | yes | Fit + predict code used in production |
| `training/*.ipynb`, `training/requirements-train.txt` | yes | Model comparison (≥ 2 models, same metrics). Not deployed |
| `*.pkl`, `*.joblib`, `*.keras`, `*.h5` | no (git-ignored) | Snapshots for the Dicoding submission; upload to Google Drive (#30) |

Data: `../data-science/data/processed/monthly_series.csv` and `weekly_series.csv` (format: api-notes §7). Seasonal calendar: `seasonal_events.csv` in the same folder; `app/seasonal_events.csv` is the copy the service reads. When the DS file changes, replace the copy in the same PR.

### Expected behaviour (implemented in #14)

- Series with less history than `min_points_required` → `insufficient_data`, never an error.
- Fitting fails for one series (e.g. all zeros) → fall back to the baseline for that series and keep going; log the reason.
- A dependency fails to import at start-up → `/health` returns `status: degraded`, `model_loaded: false`; `/forecast` returns 503 `MODEL_NOT_LOADED`.

### Results

**Pipeline test on DUMMY data, not real sales.** Real data is one week of notes (8–12 June 2026), below the 6-month / 12-week minimum, so no metric on real data exists yet. Full tables, chart and reasoning: [`training/compare_models.ipynb`](training/compare_models.ipynb). Reproduce from `ai-service/`: `python training/make_dummy.py && python training/evaluate.py`.

Rolling-origin, one step ahead, MAE/RMSE in pieces (lembar), coverage = share of actuals inside `lower`–`upper`. Test windows: last 12 months / 26 weeks (the api-notes §7 split of 3 / 4 periods is in the notebook too; with 21–28 test points its ranking is noisy).

| Model | Granularity | MAE | RMSE | Coverage | Notes |
|---|---|---|---|---|---|
| Naive (last value) | month | 553.5 | 1024.6 | 70% | baseline |
| Moving average 3 | month | 438.4 | 805.6 | 69% | baseline |
| Seasonal naive 12 | month | 337.4 | 596.8 | 73% | baseline, needs ≥ 1 year |
| Ridge, time features, no lags (α 3) | month | 327.0 | 640.9 | 77% | |
| **Ridge, time features + lags (α 10)** | month | 333.0 | 637.8 | 81% | **production** |
| Naive (last value) | week | 170.4 | 251.0 | 81% | baseline |
| Moving average 4 | week | 137.3 | 201.3 | 82% | baseline |
| Seasonal naive 52 | week | 151.7 | 225.6 | 82% | baseline, needs ≥ 1 year |
| Ridge, time features, no lags (α 3) | week | 114.5 | 173.3 | 81% | |
| **Ridge, time features + lags (α 10)** | week | 111.6 | 167.6 | 82% | **production** |

With a short history (fit on the last 12 months / 26 weeks only, closer to a shop that just started using the app) the production model has MAE 427.1 (month) and 132.4 (week), the best of the models that can run on that history.

- **Chosen model and why:** ridge regression with time features and lags, α = 10 (`RidgeTimeModel`, `app/forecasting.py`), for both granularities. It is the best or within ~2% of the best in every test window with enough test points, and it degrades least when the history is short. It cuts MAE vs. the naive baseline by about 40% (month) and 35% (week). numpy only, fitted on every call in milliseconds.
- **Features used and why** (api-notes §7): target `log1p(quantity)` (keeps forecasts ≥ 0 and tames large orders).
  - `trend` = t / n: slow growth or decline of the shop.
  - `sin`, `cos` of the position in the year (month or ISO week): yearly pattern without 11 dummy columns, which a short history cannot fit.
  - One 0/1 flag per event in `app/seasonal_events.csv` overlapping the period (school year, Hari Batik, year end): the seasons the owner and the mentor named.
  - `lag_1` and the moving average of the last 3 months / 4 weeks: the current level.
  - Columns are standardised, constant columns dropped (a flag that never fires in a short history), α = 10 shrinks the weights so 6–12 points do not overfit.
  - Forecasts are recursive for horizons > 1 and capped at twice the largest value seen.
- **Interval method** (`residual_q10_q90_dof_sqrt_h`): 10th–90th percentile of the fitted residuals, inflated by √(rows / degrees of freedom) because in-sample errors are optimistic, widened by √h for step h, back-transformed with `expm1`. Coverage on the tests above: 75–95%.
- **Fallback:** if the fit fails for one series, that series uses the naive baseline and the others keep the ridge model (logged).
- **Model download** (#30): [Google Drive: a26-cs176-forecast-model-v1.0.0.zip](https://drive.google.com/file/d/1VglUQeoryBht-QzsouHd5zzlIsjYSSNC/view?usp=sharing) (shared with `capstone@student.devacademy.id`). The service refits the model per request, so there is no single weights file; the zip holds an example fit on the dummy series (`ridge_time_features_example_fit.json`: features, scaling, coefficients, residual band, next forecasts per series), the model code, the calendar and the notebook. Rebuild with `python training/export_snapshot.py`. To load: import `RidgeTimeModel` from `app/forecasting.py` and call `fit_predict(periods, values, horizon)`.
- **Data sources and limitations:**
  - Dummy series: `training/data/dummy_*_series.csv`, made by `training/make_dummy.py`. Motif mix and quantity-per-line come from the 40 real order lines (aggregates only); history length, trend and seasonal lifts are invented. Labelled `data_source = dummy`.
  - All metrics above are pipeline tests on dummy data. Accuracy on the shop's data can only be measured once it has ≥ 6 months / 12 weeks of real orders: `python training/evaluate.py <real monthly_series.csv>`.
  - Orders placed *before* an event (e.g. September for Hari Batik on 2 October) are not captured: the flags only mark the event period itself. A "next period has an event" feature is the next thing to try once real data exists.
  - Ramadan / Idul Fitri is not in the calendar yet (#17), so the model cannot learn it.

### Preprocessing

Done before the model sees the numbers, in this order:

1. **Back-end** (api-notes §5): only `data_source = real` orders; motif names normalised; quantities summed per series (top 5 motifs, `lainnya`, `total`) and per month or ISO week; periods without orders filled with 0, so the history has no gaps.
2. **Validation** (`app/schemas.py`): periods consecutive, one granularity, ISO week exists; otherwise 400 with the field that failed.
3. **Model** (`app/forecasting.py`): leading zero periods dropped (history starts at the first order), `log1p` transform, time features built from the period, columns standardised, constant columns dropped.

## Sources

| Item | Used for | Source / licence |
|---|---|---|
| Order notes of Galeri Batik Tasik Deden (8–12 June 2026) | Motif mix and quantity distribution for the dummy data; real forecasts once enough history exists | Primary data from the UMKM, used with permission; not published (private, git-ignored) |
| Dummy series (`training/data/`) | Pipeline tests and model comparison | Generated by the team (`training/make_dummy.py`) |
| Seasonal calendar (`app/seasonal_events.csv`) | Season flags, recommendation rule 1 | Team, from the national calendar and the mentoring session; Ramadan/Idul Fitri from the SKB libur nasional will come with #17 |
| Google Gemini API (`gemini-3.1-flash-lite`) | Summary wording (`/summary`) | Google AI Studio, free tier |
| FastAPI, Pydantic, httpx, numpy, uvicorn | Service and model code | Open source (MIT / BSD) |
| matplotlib, Jupyter (training only) | Notebook and chart | Open source (PSF-based / BSD) |

