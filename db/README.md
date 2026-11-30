# Database (PostgreSQL on Neon)

> **Proposal for Dwi to review.** Written to match API contract v0.1.0. If the back-end already has its own schema or uses an ORM/migration tool (Prisma, Knex, Drizzle...), keep that and port these tables/constraints into it instead of running both.

| File | What |
|---|---|
| `migrations/001_init.sql` | Tables: `orders`, `dataset_state`, `forecast_runs`, `forecast_series`, `forecast_points`, `summaries` |
| `roles.sql` | Roles `app_rw` (back-end) and `ds_readonly` (Data Science), for `psql` with password variables |
| `roles_neon_console.sql` | Same roles for the Neon SQL Editor: random passwords nobody sees; reset them in the console to get connection strings |

Tested on PostgreSQL 17 and 18: migration, constraints, triggers, and role permissions.

**Applied on Neon** (project `a26-cs176-deden-batik`, db `deden_batik`, PG 18) on 30 Nov 2026: `001_init.sql` + `roles_neon_console.sql`.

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
2. Run the migration:
   ```bash
   psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
   ```
   No `psql` installed? Paste the file into the Neon console **SQL Editor** instead.
3. Create the roles (needs `psql` because the passwords are passed as variables):
   ```bash
   psql "$DATABASE_URL_OWNER" \
     -v app_pw="<password from your password manager>" \
     -v ds_pw="<password from your password manager>" \
     -f db/roles.sql
   ```
   Alternative without `psql`: create `app_rw` and `ds_readonly` in the Neon console (**Roles → New role**, Neon generates the password), then run the `GRANT` / `ALTER DEFAULT PRIVILEGES` lines of `roles.sql` in the SQL Editor, replacing `:"DBNAME"` with your database name (default `neondb`).
4. Hand out connection strings:
   - `app_rw` → Render env `DATABASE_URL` (back-end runtime)
   - `ds_readonly` → DS members' local `.env` as `DATABASE_URL_READONLY`
   - owner → only whoever runs migrations. Never in the app's runtime env.

## Local Postgres (optional, Podman)

```bash
podman run -d --rm --name pg -e POSTGRES_PASSWORD=local -p 5432:5432 docker.io/library/postgres:17-alpine
psql postgresql://postgres:local@localhost:5432/postgres -f db/migrations/001_init.sql
```

## Changing the schema

Add a new numbered file (`002_...sql`). Never edit a migration that has already run on Neon.
