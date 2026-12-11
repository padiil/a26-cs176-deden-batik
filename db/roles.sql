-- roles.sql — least-privilege roles for the shared Neon database.
-- Run AFTER migrations/001_init.sql, as the database owner, with psql:
--
--   psql "$DATABASE_URL_OWNER" \
--     -v app_pw="$(openssl rand -base64 24)" \
--     -v ds_pw="$(openssl rand -base64 24)" \
--     -f db/roles.sql
--
-- Better: generate the passwords into your password manager first, then pass them in.
-- Never commit passwords or put them in chat. Each role's URL goes into a secret store
-- (back-end host env for app_rw, each DS member's local .env for ds_readonly).
--
-- app_rw       -> back-end runtime (read/write data, no DDL)
-- ds_readonly  -> Data Science notebooks (SELECT only)

\set ON_ERROR_STOP on

CREATE ROLE app_rw LOGIN PASSWORD :'app_pw';
CREATE ROLE ds_readonly LOGIN PASSWORD :'ds_pw';

GRANT CONNECT ON DATABASE :"DBNAME" TO app_rw, ds_readonly;
GRANT USAGE ON SCHEMA public TO app_rw, ds_readonly;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rw;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ds_readonly;

-- Tables created later by the owner get the same grants automatically.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO ds_readonly;

-- Keep notebooks from hanging on long queries.
ALTER ROLE ds_readonly SET statement_timeout = '60s';
