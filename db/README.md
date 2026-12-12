# Database (PostgreSQL on Neon)

> **The tables already exist on Neon.** Back-end code uses them as they are:
> - Turn off ORM auto-migration (`sequelize.sync()`, `prisma migrate` / `db push`, Knex/Drizzle migrations). The `app_rw` role cannot create or alter tables, so these fail with `permission denied for schema public`.
> - Schema change = new file with the next number (`migrations/004_<name>.sql`) in a PR. Fadhil (lead) runs it on Neon after merge. Never edit a migration that has already run.
> - Matches API contract v0.2.0.

| File | What |
|---|---|
| `migrations/001_init.sql` | Tables: `orders`, `dataset_state`, `forecast_runs`, `forecast_series`, `forecast_points`, `summaries` |
| `migrations/002_admins.sql` | Table `admins` (contract v0.2.0): admin account and password hash. No account inside; the back-end script `npm run reset-password` creates it. `ds_readonly` has no access |
| `migrations/003_forecast_granularity.sql` | Contract v0.2.0 (mentoring 12 Dec): `forecast_runs.granularity` (`month`/`week`), `month` columns renamed to `period` (`YYYY-MM` or ISO week `YYYY-Www`), `months_available` → `points_available`, `summaries.recommendations` |
| `roles.sql` | Roles `app_rw` (back-end) and `ds_readonly` (Data Science), for `psql` with password variables |
| `roles_neon_console.sql` | Same roles for the Neon SQL Editor: random passwords nobody sees; reset them in the console to get connection strings |

Tested on PostgreSQL 17 and 18: migration, constraints, triggers, and role permissions.

**Applied on Neon** (project `a26-cs176-deden-batik`, db `deden_batik`, PG 18) on 30 Nov 2026: `001_init.sql` + `roles_neon_console.sql`. `002_admins.sql` and `003_forecast_granularity.sql`: not yet (run after the contract v0.2.0 PR is merged, on `main` and `dev`).

## Tables at a glance

| Table | Used by | Notes |
|---|---|---|
| `orders` | `/orders`, `/dashboard`, import | One row = one item line on a nota. No price, no customer name. `quantity` 1–100000. |
| `dataset_state` | `/forecast` (`stale` flag) | Single row; `version` bumps on any insert/update/delete of `orders`. |
| `forecast_runs` | `/forecast`, `/forecast/refresh` | Only one `running` run allowed at a time (unique partial index). `stale = source_data_version < dataset_state.version`. |
| `forecast_series`, `forecast_points` | `/forecast` | `lower <= value <= upper`, all ≥ 0. |
| `summaries` | `/summary`, `/summary/history` | `facts` (jsonb) = numbers sent to the AI service. |

The future-date rule for `order_date` lives in the back-end (Joi, Asia/Jakarta) because a CHECK cannot use `now()`.

## Setup on Neon

1. Create the project (see `docs/deploy.md` → Neon). Copy the **owner** connection string into your local shell only.
2. Run the migrations in order:
   ```bash
   psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
   ```
   `002_admins.sql` revokes access from `ds_readonly`, so run it **after** step 3 (roles). Then `003_forecast_granularity.sql`.
   No `psql` installed? Paste the file into the Neon console **SQL Editor** instead.
3. Create the roles (needs `psql` because the passwords are passed as variables):
   ```bash
   psql "$DATABASE_URL_OWNER" \
     -v app_pw="<password from your password manager>" \
     -v ds_pw="<password from your password manager>" \
     -f db/roles.sql
   ```
   Alternative without `psql`: create `app_rw` and `ds_readonly` in the Neon console (**Roles → New role**, Neon generates the password), then run the `GRANT` / `ALTER DEFAULT PRIVILEGES` lines of `roles.sql` in the SQL Editor, replacing `:"DBNAME"` with your database name (default `neondb`).
4. Hand out connection strings (private WhatsApp chat only, see `CONTRIBUTING.md`):
   - `app_rw` on branch `main` → back-end host env `DATABASE_URL` (host not chosen yet, issue #11; use the **pooled** host)
   - `ds_readonly` → DS members' local `.env` as `DATABASE_URL_READONLY`
   - owner → only whoever runs migrations. Never in the app's runtime env.

## Branches: `main` and `dev`

| Neon branch | Used by | Notes |
|---|---|---|
| `main` | Deployed back-end, demo, DS (`ds_readonly`) | Real + labelled dummy data |
| `dev` | FE/BE on laptops (`app_rw`) | Copy of `main` made with Neon branching. Test imports and deletes go here |

Create `dev` in the Neon console: **Branches → New branch** (parent `main`). Roles are copied, but their passwords are not shown: reset `app_rw` on the `dev` branch to get its connection string. Tracked in issue #18.

When the schema changes, run the new migration on **both** branches.

## Local Postgres (optional, Podman or Docker)

```bash
podman run -d --rm --name pg -e POSTGRES_PASSWORD=local -p 5432:5432 docker.io/library/postgres:17-alpine
# Docker: same command with `docker` instead of `podman`
podman exec -i pg psql -U postgres < db/migrations/001_init.sql
podman exec -i pg psql -U postgres < db/migrations/002_admins.sql   # fails on the REVOKE line unless roles.sql ran first; see below
podman exec -i pg psql -U postgres < db/migrations/003_forecast_granularity.sql
```

Local `DATABASE_URL=postgresql://postgres:local@localhost:5432/postgres`. Most people should use the Neon `dev` branch instead; this is for working offline.

`002_admins.sql` refers to the `ds_readonly` role. On a local database without roles, create it first: `podman exec -i pg psql -U postgres -c "CREATE ROLE ds_readonly"`.

## Changing the schema

Add a new file with the next number (`003_...sql`). Never edit a migration that has already run on Neon.
