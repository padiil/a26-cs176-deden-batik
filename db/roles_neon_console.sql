-- roles_neon_console.sql — same roles as roles.sql, for the Neon SQL Editor (no psql variables).
--
-- Roles are created with a random password that nobody sees. Afterwards, the project owner
-- opens Neon console -> Branch -> Roles, clicks "Reset password" on each role, and copies the
-- connection string straight into its secret store (back-end host env / DS member's .env).
--
-- Why not create the roles in the Neon UI? UI-created roles join neon_superuser, which would
-- give ds_readonly far more than SELECT. SQL-created roles get only the grants below.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    EXECUTE format('CREATE ROLE app_rw LOGIN PASSWORD %L', gen_random_uuid()::text || gen_random_uuid()::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_readonly') THEN
    EXECUTE format('CREATE ROLE ds_readonly LOGIN PASSWORD %L', gen_random_uuid()::text || gen_random_uuid()::text);
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_rw, ds_readonly', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO app_rw, ds_readonly;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rw;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ds_readonly;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_rw;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO ds_readonly;

ALTER ROLE ds_readonly SET statement_timeout = '60s';

-- Verify: both roles exist and are NOT members of neon_superuser.
SELECT r.rolname,
       pg_has_role(r.rolname, 'neon_superuser', 'MEMBER') AS is_neon_superuser
FROM pg_roles r
WHERE r.rolname IN ('app_rw', 'ds_readonly');
