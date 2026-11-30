-- 001_init.sql — shared schema for the Deden Batik admin app (team A26-CS176)
-- PROPOSAL: matches API contract v0.1.0 (docs/api/backend.openapi.yaml). Dwi (BE) reviews/owns it.
-- Run as the database owner. Idempotent only on a fresh database.
-- Columns are snake_case; the back-end maps them to the camelCase API fields.

BEGIN;

CREATE TYPE data_source AS ENUM ('real', 'dummy');
CREATE TYPE forecast_run_status AS ENUM ('running', 'succeeded', 'failed');
CREATE TYPE forecast_series_type AS ENUM ('motif', 'other', 'total');
CREATE TYPE forecast_series_status AS ENUM ('ok', 'insufficient_data', 'unavailable');
CREATE TYPE summary_source AS ENUM ('gemini', 'template');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- orders: one row = one item line on one handwritten note (nota)
-- Not stored on purpose: price, total, down payment, customer name/contact.
-- "Not in the future" is validated by the back-end (Asia/Jakarta); CHECK cannot use now().
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_date    date        NOT NULL,
  motif         varchar(60) NOT NULL CHECK (btrim(motif) <> ''),
  color         varchar(60)          CHECK (color IS NULL OR btrim(color) <> ''),
  quantity      integer     NOT NULL CHECK (quantity BETWEEN 1 AND 100000),
  customer_city varchar(60) NOT NULL CHECK (btrim(customer_city) <> ''),
  note_ref      varchar(40)          CHECK (note_ref IS NULL OR btrim(note_ref) <> ''),
  data_source   data_source NOT NULL DEFAULT 'real',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX orders_order_date_idx      ON orders (order_date DESC);
CREATE INDEX orders_motif_idx           ON orders (motif);
CREATE INDEX orders_customer_city_idx   ON orders (customer_city);
CREATE INDEX orders_note_ref_idx        ON orders (note_ref) WHERE note_ref IS NOT NULL;
CREATE INDEX orders_source_date_idx     ON orders (data_source, order_date);

CREATE TRIGGER orders_set_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- dataset_state: one row whose version bumps on every change to orders
-- (insert, update, delete, truncate). A forecast is "stale" when it was computed
-- from an older version. This also catches deletes, which updated_at cannot.
-- ---------------------------------------------------------------------------
CREATE TABLE dataset_state (
  id          smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version     bigint      NOT NULL DEFAULT 0,
  changed_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO dataset_state (id) VALUES (1);

CREATE FUNCTION bump_dataset_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE dataset_state SET version = version + 1, changed_at = now() WHERE id = 1;
  RETURN NULL;
END;
$$;

CREATE TRIGGER orders_bump_dataset_version
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON orders
  FOR EACH STATEMENT EXECUTE FUNCTION bump_dataset_version();

-- ---------------------------------------------------------------------------
-- Forecasts: one run = one call to the AI service /forecast
-- GET /forecast reads the latest succeeded run.
-- stale = run.source_data_version < dataset_state.version
-- ---------------------------------------------------------------------------
CREATE TABLE forecast_runs (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status               forecast_run_status NOT NULL DEFAULT 'running',
  source_data_version  bigint      NOT NULL,
  model_name           varchar(60),
  model_version        varchar(60),
  interval_method      varchar(60),
  horizon              smallint    NOT NULL DEFAULT 3 CHECK (horizon BETWEEN 1 AND 3),
  last_actual_month    char(7)     CHECK (last_actual_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  error_code           varchar(60),
  created_at           timestamptz NOT NULL DEFAULT now(),
  finished_at          timestamptz
);

CREATE INDEX forecast_runs_latest_ok_idx ON forecast_runs (created_at DESC) WHERE status = 'succeeded';

-- At most one refresh at a time (POST /forecast/refresh -> "already_running").
CREATE UNIQUE INDEX forecast_runs_one_running_idx ON forecast_runs ((true)) WHERE status = 'running';

CREATE TABLE forecast_series (
  run_id            uuid        NOT NULL REFERENCES forecast_runs (id) ON DELETE CASCADE,
  series_id         varchar(60) NOT NULL CHECK (series_id ~ '^[a-z0-9-]+$'),
  label             varchar(60) NOT NULL,
  type              forecast_series_type   NOT NULL,
  status            forecast_series_status NOT NULL,
  months_available  integer     NOT NULL CHECK (months_available >= 0),
  PRIMARY KEY (run_id, series_id)
);

CREATE TABLE forecast_points (
  run_id     uuid        NOT NULL,
  series_id  varchar(60) NOT NULL,
  month      char(7)     NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  value      integer     NOT NULL CHECK (value >= 0),
  lower      integer     NOT NULL CHECK (lower >= 0),
  upper      integer     NOT NULL CHECK (upper >= 0),
  PRIMARY KEY (run_id, series_id, month),
  FOREIGN KEY (run_id, series_id) REFERENCES forecast_series (run_id, series_id) ON DELETE CASCADE,
  CHECK (lower <= value AND value <= upper)
);

-- ---------------------------------------------------------------------------
-- Summaries (history of generated insight paragraphs)
-- facts = exact numbers sent to the AI service, shown under the text.
-- ---------------------------------------------------------------------------
CREATE TABLE summaries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_from        date         NOT NULL,
  period_to          date         NOT NULL,
  period_label       varchar(40)  NOT NULL,
  data_source_filter varchar(10)  NOT NULL DEFAULT 'all' CHECK (data_source_filter IN ('real', 'dummy', 'all')),
  text               text         NOT NULL,
  source             summary_source NOT NULL,
  fallback_reason    varchar(40)  CHECK (fallback_reason IN (
                       'GEMINI_TIMEOUT', 'GEMINI_QUOTA_EXCEEDED', 'GEMINI_ERROR',
                       'GEMINI_OUTPUT_REJECTED', 'AI_SERVICE_UNAVAILABLE', 'NO_DATA')),
  facts              jsonb        NOT NULL,
  forecast_run_id    uuid         REFERENCES forecast_runs (id) ON DELETE SET NULL,
  created_at         timestamptz  NOT NULL DEFAULT now(),
  CHECK (period_from <= period_to),
  CHECK (NOT (source = 'gemini' AND fallback_reason IS NOT NULL))
);

CREATE INDEX summaries_created_at_idx ON summaries (created_at DESC);

COMMIT;
