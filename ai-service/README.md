# AI Service — Deden Batik (A26-CS176)

FastAPI service that forecasts monthly order quantity per batik motif (1–3 months ahead) and turns dashboard numbers into a one-paragraph insight summary. Called only by the Express back-end.

> **Status: skeleton.** Endpoints follow the contract and pass the contract tests, but:
> - `/forecast` uses `StubForecaster` (repeats the last month, ±20%). Not a real model. → `app/forecasting.py`, TODO(Iqbal)
> - `/summary` uses the template only; Gemini is not wired yet. → `app/summary.py`, TODO(Fadhil)

## Problem

- **Users:** the admin of Galeri Batik Tasik Deden (and the owner, who reads the summaries).
- **Before this solution:** every order is written by hand in a book. Which motifs sell most, where customers come from, and what next month might look like all depend on the admin's memory.
- **What the model does:** learns monthly demand per motif from the order history and estimates the next 1–3 months with a range, so the admin can plan instead of guessing.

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
| `GEMINI_API_KEY` | no | Without it, summaries use the template. |
| `GEMINI_MODEL` | no | Gemini model name; never hardcode it. |
| `GEMINI_TIMEOUT_SECONDS` | no | Default 10. |
| `MODEL_PATH` | no | Not read by the code yet. Planned default `models/forecaster.onnx` (issue #14); see Model below. |

## Layout

```
app/
  main.py          FastAPI app, routers, error handlers (no CORS on purpose)
  config.py        env settings
  errors.py        error envelope {success:false, error:{code,message,details}}
  security.py      X-API-Key check (constant-time, fails closed)
  schemas.py       Pydantic models = ai-service.openapi.yaml
  forecasting.py   Forecaster interface + StubForecaster  ← replace with the trained model
  summary.py       direction rule + template summary       ← add Gemini here
  routers/         health.py, forecast.py, summary.py
tests/
  test_contract.py
models/            exported inference model + constants (committed; added in #14)
training/          training notebooks + requirements-train.txt (not deployed; added in #14)
```

## Deploy (Vercel, Python runtime)

Vercel detects `app/main.py` as the FastAPI entrypoint and installs `requirements.txt`. See [`../docs/deploy.md`](../docs/deploy.md) → layanan AI.

- Project root directory: `ai-service`
- `vercel.json`: function timeout (30 s). `.python-version`: Python 3.12. `.vercelignore`: keeps tests, training code and the venv out of the bundle.
- Env: `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
- Bundle limit is 500 MB. Do **not** add `tensorflow` to `requirements.txt`; the runtime only needs `numpy` + `onnxruntime`.
- Vercel Hobby only auto-deploys commits authored by the project owner (Fadhil). After merging someone else's PR here, Fadhil triggers the deploy. See [`../CONTRIBUTING.md`](../CONTRIBUTING.md) section 6 and issue #22.
- The `Dockerfile` is kept for local runs or a container host.

## Model

### Files

| File | Committed? | What |
|---|---|---|
| `models/forecaster.onnx` | **yes** | Exported inference model. Vercel deploys from git, so the model must be in the repo |
| `models/forecaster.json` | **yes** | Normalisation constants, residual quantiles for the interval, model name and version |
| `*.keras`, `*.h5`, `*.pkl`, `*.joblib` | no (git-ignored) | Training checkpoints; keep them on Google Drive |
| `training/*.ipynb`, `training/requirements-train.txt` | yes | Training code (`tensorflow`, `tf2onnx`, ...). Not deployed |

Training data: `../data-science/data/processed/monthly_series.csv` (format: api-notes §7).

### Expected behaviour (implemented in #14)

- No model file and `MODEL_PATH` empty → `StubForecaster`, so tests and other people's local runs keep working.
- `MODEL_PATH` set but the model fails to load → `/health` returns `status: degraded`, `model_loaded: false`; `/forecast` returns 503 `MODEL_NOT_LOADED` (both already in the contract).

### Results

To be filled by Iqbal once training is done:

| Model | MAE (test) | RMSE (test) | Notes |
|---|---|---|---|
| Naive baseline (mean of last 3 months) | | | |
| LSTM | | | |
| GRU | | | |

- Chosen model and why:
- Preprocessing: normalisation, 6-month window, month feature
- Interval method (`interval_method`):
- Training checkpoints (Google Drive link, shared with `capstone@student.devacademy.id`):
- Data sources (real vs dummy) and limitations:
