# AI Service — Deden Batik (A26-CS176)

FastAPI service that forecasts order quantity per batik motif, per month (1–3 months ahead) or per week (1–4 weeks ahead), and turns dashboard numbers into a one-paragraph insight summary with up to 3 recommendations. Called only by the Express back-end.

> **Status: skeleton.** Endpoints follow the contract and pass the contract tests, but:
> - `/forecast` uses `StubForecaster` (repeats the last period, ±20%). Not a real model. → `app/forecasting.py`, TODO(Iqbal, #14)
> - `/summary` is done (#15): Gemini rewrites the template summary and the rule-based recommendations, with a number check and template fallback. The seasonal calendar in `app/seasonal_events.csv` is a provisional copy (fixed-date seasons only) until #17 delivers the DS file with Ramadan/Idul Fitri.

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
| `GEMINI_TIMEOUT_SECONDS` | no | Default 10. |
| `GEMINI_THINKING` | no | Number = `thinkingBudget` (`0` = off), word = `thinkingLevel` (`low`, `minimal`), empty = model default. Models accept different ones; a rejected value shows up as `GEMINI_ERROR` (HTTP 400) in the logs. |

## Layout

```
app/
  main.py          FastAPI app, routers, error handlers (no CORS on purpose)
  config.py        env settings
  errors.py        error envelope {success:false, error:{code,message,details}}
  security.py      X-API-Key check (constant-time, fails closed)
  schemas.py       Pydantic models = ai-service.openapi.yaml
  forecasting.py   Forecaster interface + StubForecaster  ← replace with the chosen model (fit + predict)
  summary.py       direction rule, template summary, recommendation rules, Gemini prompt + number check
  gemini.py        Gemini REST call (httpx); maps timeout/429/errors to fallback_reason
  seasonal.py      reads seasonal_events.csv (copy of the DS calendar) for recommendation rule 1
  routers/         health.py, forecast.py, summary.py
tests/
  test_contract.py
training/          comparison notebooks + requirements-train.txt (not deployed; added in #14)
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
5. Any failure → template, HTTP 200: timeout → `GEMINI_TIMEOUT`, 429 → `GEMINI_QUOTA_EXCEEDED`, other HTTP/network/blocked → `GEMINI_ERROR`, check failed or not JSON → `GEMINI_OUTPUT_REJECTED`. The reason is logged.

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

To be filled by Iqbal. Evaluate on **real** data with rolling-origin (api-notes §7); results on dummy data go in a separate row marked "pipeline test".

| Model | Granularity | MAE | RMSE | Notes |
|---|---|---|---|---|
| Naive baseline (last value / moving average) | month, week | | | |
| (simple model with time features) | month, week | | | |

- Chosen model and why:
- Features used and why (api-notes §7 → Fitur waktu):
- Interval method (`interval_method`):
- Model snapshot for submission (Google Drive link, shared with `capstone@student.devacademy.id`):
- Data sources (real vs dummy) and limitations:
