-- 002_admins.sql — admin account stored in the database (API contract v0.2.0)
-- Replaces the ADMIN_USERNAME / ADMIN_PASSWORD_HASH env vars so the admin can change
-- their own password (PUT /auth/password). The account itself is created by the
-- back-end script `npm run reset-password`, not here: this file holds no credentials.
-- Run as the database owner (same role that ran roles.sql), on every Neon branch (main, dev).

BEGIN;

CREATE TABLE admins (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username              varchar(40)  NOT NULL UNIQUE CHECK (btrim(username) <> ''),
  display_name          varchar(60)  NOT NULL DEFAULT 'Admin Deden Batik',
  password_hash         text         NOT NULL,
  -- true after `npm run reset-password`: every endpoint except login, /auth/me,
  -- /auth/password and /health answers 403 PASSWORD_CHANGE_REQUIRED.
  must_change_password  boolean      NOT NULL DEFAULT true,
  -- Tokens issued before this moment are rejected (401 UNAUTHORIZED).
  password_changed_at   timestamptz  NOT NULL DEFAULT now(),
  created_at            timestamptz  NOT NULL DEFAULT now(),
  updated_at            timestamptz  NOT NULL DEFAULT now()
);

CREATE TRIGGER admins_set_updated_at
  BEFORE UPDATE ON admins
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- roles.sql grants SELECT on every new table to ds_readonly through default privileges.
-- Password hashes are not analysis data: take that grant back.
REVOKE ALL ON admins FROM ds_readonly;

COMMIT;
