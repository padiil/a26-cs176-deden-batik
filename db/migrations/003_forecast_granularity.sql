-- 003_forecast_granularity.sql — weekly forecasts and summary recommendations (API contract v0.2.0)
-- Mentoring 12 Dec 2026: forecast per week as well as per month, refit the model on every
-- refresh, and add recommendations to the insight summary.
--   * forecast_runs gets a granularity (month | week); one refresh stores one run per granularity.
--   * "month" columns become "period": YYYY-MM for month, ISO week YYYY-Www for week.
--   * summaries.recommendations stores the 0-3 action sentences returned with the text.
-- Run as the database owner, after 002, on every Neon branch (main, dev).
-- Assumes the forecast tables hold no rows yet (the back-end refresh is not live);
-- existing rows would be kept and treated as monthly.

BEGIN;

CREATE TYPE forecast_granularity AS ENUM ('month', 'week');

-- forecast_runs -------------------------------------------------------------
ALTER TABLE forecast_runs
  ADD COLUMN granularity forecast_granularity NOT NULL DEFAULT 'month';

ALTER TABLE forecast_runs DROP CONSTRAINT forecast_runs_horizon_check;
ALTER TABLE forecast_runs DROP CONSTRAINT forecast_runs_last_actual_month_check;
ALTER TABLE forecast_runs RENAME COLUMN last_actual_month TO last_actual_period;
ALTER TABLE forecast_runs ALTER COLUMN last_actual_period TYPE varchar(8);

ALTER TABLE forecast_runs
  ADD CONSTRAINT forecast_runs_horizon_check CHECK (
    (granularity = 'month' AND horizon BETWEEN 1 AND 3)
    OR (granularity = 'week' AND horizon BETWEEN 1 AND 4)
  ),
  ADD CONSTRAINT forecast_runs_last_actual_period_check CHECK (
    last_actual_period IS NULL
    OR (granularity = 'month' AND last_actual_period ~ '^\d{4}-(0[1-9]|1[0-2])$')
    OR (granularity = 'week' AND last_actual_period ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$')
  );

-- GET /forecast?granularity=... reads the latest succeeded run of that granularity.
DROP INDEX forecast_runs_latest_ok_idx;
CREATE INDEX forecast_runs_latest_ok_idx
  ON forecast_runs (granularity, created_at DESC) WHERE status = 'succeeded';

-- Still at most one running row in total: a refresh runs month, then week, one after the other.

-- forecast_series ------------------------------------------------------------
ALTER TABLE forecast_series RENAME COLUMN months_available TO points_available;

-- forecast_points ------------------------------------------------------------
ALTER TABLE forecast_points DROP CONSTRAINT forecast_points_month_check;
ALTER TABLE forecast_points RENAME COLUMN month TO period;
ALTER TABLE forecast_points ALTER COLUMN period TYPE varchar(8);
ALTER TABLE forecast_points
  ADD CONSTRAINT forecast_points_period_check CHECK (
    period ~ '^\d{4}-(0[1-9]|1[0-2])$' OR period ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'
  );

-- summaries ------------------------------------------------------------------
ALTER TABLE summaries
  ADD COLUMN recommendations jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(recommendations) = 'array' AND jsonb_array_length(recommendations) <= 3);

COMMIT;
