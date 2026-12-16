# A26-CS176 — Deden Batik

Capstone project Asah 2026 (led by Dicoding, supported by GoTo), team **A26-CS176**.

Admin web app for **Galeri Batik Tasik Deden** (Tasikmalaya) to record orders, see demand patterns (top motifs, customer regions, monthly trend), forecast demand per motif (1–3 months or 1–4 weeks ahead, refitted on every data change), and generate a plain-language insight summary with Gemini.

**Problem.** Every order is written by hand in a book, so the admin cannot easily tell which motifs sell most, where buyers come from, or what next month may look like. **Users:** the shop admin; the owner reads the summaries.

## Start here

1. Send your GitHub username to Fadhil (lead, `padiil`) and accept the repo invitation.
2. Read [`CONTRIBUTING.md`](CONTRIBUTING.md): tools (Git Bash on Windows), first steps, branches and PRs, reviews, deploy limits, secrets.
3. Follow the guide for your role:
   - Front-end / back-end: [`docs/onboarding-fs.md`](docs/onboarding-fs.md)
   - Data science / AI: [`docs/onboarding-ds-ai.md`](docs/onboarding-ds-ai.md)

Open contract questions: issue #21.

## Team

| Name | Learning path | Area |
|---|---|---|
| Najwa Shafa Syahidah | AI Full-Stack Developer | Front-end |
| Dwi Arbi Nugroho | AI Full-Stack Developer | Back-end, deploy |
| Fadil Darmawan | Data Science Specialist | Data wrangling, analysis |
| Insiroh Amaliana | Data Science Specialist | Analysis, metric definitions, time-series dataset |
| Fadhil Gani (lead) | Next-Gen AI Engineer | AI service, forecasting model, summary (Gemini) |
| Iqbal Mutaqin | Next-Gen AI Engineer | UMKM PIC contact, trial with the UMKM |

## Architecture

```
React + Vite (Vercel) ──▶ Express /api/v1 (host TBD) ──X-API-Key──▶ FastAPI (Vercel Python) ──▶ Gemini API
                                 │
                                 ▼
                          PostgreSQL (Neon)
```

The browser never calls the AI service or Gemini directly; keys and the AI service URL stay on the server.

## API contract

| File | Scope |
|---|---|
| [`docs/api/backend.openapi.yaml`](docs/api/backend.openapi.yaml) | Public Express API used by the front-end |
| [`docs/api/ai-service.openapi.yaml`](docs/api/ai-service.openapi.yaml) | Internal FastAPI service used by the back-end |
| [`docs/api/api-notes.md`](docs/api/api-notes.md) | Rules OpenAPI cannot express: metrics, import rules, fallbacks, open decisions |

Mock the back-end for front-end work:

```bash
npx @stoplight/prism-cli@5.14.2 mock docs/api/backend.openapi.yaml   # http://127.0.0.1:4010 (pinned: newer versions need Node 24)
```

Contract changes go through a pull request. See `api-notes.md` → "Cara mengubah kontrak".

## Repository layout

```
docs/
  api/            OpenAPI contracts + notes
  demo/           demo script + labelled dummy import files
  templates/      CSV import template
  deploy.md       accounts, secrets, deploy steps (GitHub, Neon, Vercel, back-end host)
db/               PostgreSQL schema + least-privilege roles (applied on Neon)
ai-service/       FastAPI: forecasting model (refit per request) + Gemini summary, contract-tested
  training/       model comparison notebook, dummy generator, evaluation (not deployed)
data-science/     notebooks, processed datasets, data dictionary
frontend/         React + Vite + Tailwind + shadcn/ui + Recharts   (issue #13)
backend/          Express + Joi + PostgreSQL                       (issue #20)
```

Each app folder has its own README with setup and run instructions, plus a `.env.example`.

## Setup and run

Requirements: Git, Node.js 22+, Python 3.12, a PostgreSQL database (Neon free tier or local).

```bash
git clone git@github.com:padiil/a26-cs176-deden-batik.git
cd a26-cs176-deden-batik
```

| Part | Setup | Run | Details |
|---|---|---|---|
| Database | Run `db/migrations/*.sql` in order, then `db/roles_neon_console.sql` | — | [`db/README.md`](db/README.md) |
| AI service | `cd ai-service && python -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt && cp .env.example .env` | `uvicorn app.main:app --reload` → http://127.0.0.1:8000/docs. Tests: `python -m pytest -q` | [`ai-service/README.md`](ai-service/README.md) |
| Back-end | `cd backend && npm install && cp .env.example .env` (fill `DATABASE_URL`, `JWT_SECRET`, `AI_SERVICE_URL`, `AI_SERVICE_KEY`) | `npm run dev` | `backend/README.md` |
| Front-end | `cd frontend && npm install && cp .env.example .env` (`VITE_API_BASE_URL`) | `npm run dev` | `frontend/README.md` |
| Data science | `cd data-science && pip install -r requirements.txt && cp .env.example .env` | open `notebooks/` in Jupyter | [`data-science/README.md`](data-science/README.md) |

Demo data for a **dev** database (never production): [`docs/demo/`](docs/demo/README.md).

## ML model

- Code and comparison: [`ai-service/README.md` → Model](ai-service/README.md#model), notebook `ai-service/training/compare_models.ipynb`.
- Download: [a26-cs176-forecast-model-v1.0.0.zip (Google Drive)](https://drive.google.com/file/d/1VglUQeoryBht-QzsouHd5zzlIsjYSSNC/view?usp=sharing), shared with `capstone@student.devacademy.id`. The service refits the model on every call, so the zip holds an example fit, the model code and the notebook. Load it by importing `RidgeTimeModel` from `ai-service/app/forecasting.py`.

## Live services

| Service | URL |
|---|---|
| Web app | (issue #13) |
| Back-end API | (issue #11) |
| AI service (Swagger) | https://a26-cs176-ai.vercel.app/docs (endpoints need the server-side API key) |

## Status

| Part | State |
|---|---|
| API contract | v0.2.1 (PR #32, #33) |
| AI service | Live. Forecast: ridge regression with time features, compared with 3 baselines (metrics on dummy data; real data is one week). Summary: Gemini with number check and template fallback. Deployed by GitHub Actions |
| Back-end | Login, CRUD, import, dashboard, forecast and summary in progress; moving into `backend/` (#20) |
| Front-end | Moving into `frontend/` (#13) |
| Database | Neon (Singapore, PG 18): schema + roles applied |
| Task board | [GitHub Projects #6](https://github.com/users/padiil/projects/6) |

## Data and privacy

- Raw order notes from the UMKM (photos with customer names, bank account, phone numbers, prices) are **never committed**. Only cleaned data without prices or customer names goes into `data-science/data/processed/`.
- Dummy data is always labelled (`data_source = dummy`, `DUMMY-` note numbers) and used only for tests and the dev database. Production forecasts and final metrics use real orders only.
- Never commit `.env`, API keys, or passwords.
