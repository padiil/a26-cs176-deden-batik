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

```bash
cd ai-service
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp .env.example .env              # set AI_SERVICE_KEY (openssl rand -hex 32)
.venv/bin/uvicorn app.main:app --reload
```

- Swagger UI: http://localhost:8000/docs
- Health: `curl localhost:8000/health`
- Protected endpoints need `-H "X-API-Key: <AI_SERVICE_KEY>"`.

Tests:

```bash
.venv/bin/pytest -q
```

## Environment

| Variable | Required | Notes |
|---|---|---|
| `AI_SERVICE_KEY` | yes | Shared secret with the back-end. If empty, every protected request is rejected (fails closed). |
| `GEMINI_API_KEY` | no | Without it, summaries use the template. |
| `GEMINI_MODEL` | no | Gemini model name; never hardcode it. |
| `GEMINI_TIMEOUT_SECONDS` | no | Default 10. |
| `MODEL_PATH` | later | Path to the trained model file. |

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
```

## Deploy (Vercel, Python runtime)

Vercel detects `app/main.py` as the FastAPI entrypoint and installs `requirements.txt`. See [`../docs/deploy.md`](../docs/deploy.md) → layanan AI.

- Project root directory: `ai-service`
- `vercel.json`: function timeout (30 s). `.python-version`: Python 3.12. `.vercelignore`: keeps tests and the venv out of the bundle.
- Env: `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
- Bundle limit is 500 MB. Full TensorFlow will not fit comfortably; export the trained model to ONNX or TFLite and load it with a lightweight runtime.
- The `Dockerfile` is kept for local runs or a container host.

## Model

To be filled by Iqbal once training is done:

| Model | MAE (test) | RMSE (test) | Notes |
|---|---|---|---|
| Naive baseline (mean of last 3 months) | | | |
| LSTM | | | |
| GRU | | | |

- Chosen model and why:
- Preprocessing: normalisation, 6-month window, month feature
- Interval method (`interval_method`):
- Download link (Google Drive, shared with `capstone@student.devacademy.id`):
- Data sources (real vs dummy) and limitations:
