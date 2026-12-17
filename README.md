# A26-CS176 — Deden Batik

Capstone project Asah 2026 (led by Dicoding, supported by GoTo), team **A26-CS176**.

Admin web app for **Galeri Batik Tasik Deden** (Tasikmalaya) to record orders, see demand patterns (top motifs, customer regions, monthly trend), forecast monthly demand per motif 1–3 months ahead, and generate a plain-language insight summary.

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
| Fadhil Gani (lead) | Next-Gen AI Engineer | AI service, summary (Gemini) |
| Iqbal Mutaqin | Next-Gen AI Engineer | Forecasting model, UMKM PIC contact |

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
  templates/      CSV import template
  deploy.md       accounts, secrets, deploy steps (GitHub, Neon, Vercel, back-end host)
db/               PostgreSQL schema + least-privilege roles (applied on Neon)
ai-service/       FastAPI skeleton: contract-tested, stub forecaster + template summary
data-science/     Notebook layout, data sources, read-only DB access
frontend/         React + Vite + Tailwind + shadcn/ui + Recharts   (not here yet: issue #13, see docs/onboarding-fs.md)
backend/          Express + Joi + PostgreSQL                       (not here yet: issue #20, see docs/onboarding-fs.md)
```

Each app folder has its own README with setup and run instructions, plus a `.env.example`.

## Status

| Part | State |
|---|---|
| API contract | v0.1.0 draft, needs review by the whole team |
| AI service | Skeleton live at https://a26-cs176-ai.vercel.app (25 contract tests pass). Forecast is a stub, summary is template-only |
| Database | Created on Neon (Singapore, PG 18): schema + roles applied |
| Deploy | GitHub + Neon + AI service (Vercel) done; back-end host and FE pending. See `docs/deploy.md` |
| Task board | [GitHub Projects #6](https://github.com/users/padiil/projects/6) |

## Data and privacy

- Raw order notes from the UMKM (photos with customer names, bank account, phone numbers, prices) are **never committed**. Only cleaned data without prices or customer names goes into `data-science/data/processed/`.
- Dummy data is always labelled `dataSource: "dummy"` and shown as such in the app.
- The forecasting model is refitted on real orders at every refresh, so no weights file is deployed. A model snapshot for the submission goes to Google Drive (shared with `capstone@student.devacademy.id`) and is linked from `ai-service/README.md`.
- The production database holds real orders only. Dummy data is used only to test the pipeline and in local/dev databases (api-notes §7).
- Never commit `.env`, API keys, or passwords.
