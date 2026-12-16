/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Migrasi: Buat tabel forecast_runs, forecast_series, forecast_points, dan summaries
 * sesuai kontrak API (mendukung granularitas month/week dan recommendations).
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
    pgm.createType('forecast_run_status', ['running', 'succeeded', 'failed']);
    pgm.createType('forecast_granularity', ['month', 'week']);
    pgm.createType('forecast_series_type', ['motif', 'other', 'total']);
    pgm.createType('forecast_series_status', ['ok', 'insufficient_data', 'unavailable']);
    pgm.createType('summary_source', ['gemini', 'template']);

    pgm.createTable('forecast_runs', {
        id: {
            type: 'UUID',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        status: {
            type: 'forecast_run_status',
            notNull: true,
            default: 'running',
        },
        granularity: {
            type: 'forecast_granularity',
            notNull: true,
            default: 'month',
        },
        source_data_version: {
            type: 'BIGINT',
            notNull: true,
        },
        model_name: {
            type: 'VARCHAR(60)',
        },
        model_version: {
            type: 'VARCHAR(60)',
        },
        interval_method: {
            type: 'VARCHAR(60)',
        },
        horizon: {
            type: 'SMALLINT',
            notNull: true,
            default: 3,
        },
        last_actual_period: {
            type: 'VARCHAR(8)',
        },
        error_code: {
            type: 'VARCHAR(60)',
        },
        created_at: {
            type: 'TIMESTAMPTZ',
            notNull: true,
            default: pgm.func('now()'),
        },
        finished_at: {
            type: 'TIMESTAMPTZ',
        },
    });

    pgm.addConstraint('forecast_runs', 'forecast_runs_horizon_check', {
        check: "(granularity = 'month' AND horizon BETWEEN 1 AND 3) OR (granularity = 'week' AND horizon BETWEEN 1 AND 4)",
    });

    pgm.addConstraint('forecast_runs', 'forecast_runs_last_actual_period_check', {
        check: "last_actual_period IS NULL OR (granularity = 'month' AND last_actual_period ~ '^\\d{4}-(0[1-9]|1[0-2])$') OR (granularity = 'week' AND last_actual_period ~ '^\\d{4}-W(0[1-9]|[1-4]\\d|5[0-3])$')",
    });

    pgm.sql(`
        CREATE INDEX forecast_runs_latest_ok_idx
        ON forecast_runs (granularity, created_at DESC)
        WHERE status = 'succeeded';
    `);

    pgm.sql(`
        CREATE UNIQUE INDEX forecast_runs_one_running_idx
        ON forecast_runs ((true))
        WHERE status = 'running';
    `);

    pgm.createTable('forecast_series', {
        run_id: {
            type: 'UUID',
            notNull: true,
            references: '"forecast_runs"(id)',
            onDelete: 'CASCADE',
        },
        series_id: {
            type: 'VARCHAR(60)',
            notNull: true,
            check: "series_id ~ '^[a-z0-9-]+$'",
        },
        label: {
            type: 'VARCHAR(60)',
            notNull: true,
        },
        type: {
            type: 'forecast_series_type',
            notNull: true,
        },
        status: {
            type: 'forecast_series_status',
            notNull: true,
        },
        points_available: {
            type: 'INTEGER',
            notNull: true,
            check: 'points_available >= 0',
        },
    });

    pgm.addConstraint('forecast_series', 'forecast_series_pkey', {
        primaryKey: ['run_id', 'series_id'],
    });

    pgm.createTable('forecast_points', {
        run_id: {
            type: 'UUID',
            notNull: true,
        },
        series_id: {
            type: 'VARCHAR(60)',
            notNull: true,
        },
        period: {
            type: 'VARCHAR(8)',
            notNull: true,
            check: "period ~ '^\\d{4}-(0[1-9]|1[0-2])$' OR period ~ '^\\d{4}-W(0[1-9]|[1-4]\\d|5[0-3])$'",
        },
        value: {
            type: 'INTEGER',
            notNull: true,
            check: 'value >= 0',
        },
        lower: {
            type: 'INTEGER',
            notNull: true,
            check: 'lower >= 0',
        },
        upper: {
            type: 'INTEGER',
            notNull: true,
            check: 'upper >= 0',
        },
    });

    pgm.addConstraint('forecast_points', 'forecast_points_pkey', {
        primaryKey: ['run_id', 'series_id', 'period'],
    });

    pgm.addConstraint('forecast_points', 'forecast_points_series_fkey', {
        foreignKeys: {
            columns: ['run_id', 'series_id'],
            references: 'forecast_series(run_id, series_id)',
            onDelete: 'CASCADE',
        },
    });

    pgm.addConstraint('forecast_points', 'forecast_points_bounds_check', {
        check: 'lower <= value AND value <= upper',
    });

    pgm.createTable('summaries', {
        id: {
            type: 'UUID',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        period_from: {
            type: 'DATE',
            notNull: true,
        },
        period_to: {
            type: 'DATE',
            notNull: true,
        },
        period_label: {
            type: 'VARCHAR(40)',
            notNull: true,
        },
        data_source_filter: {
            type: 'VARCHAR(10)',
            notNull: true,
            default: 'all',
            check: "data_source_filter IN ('real', 'dummy', 'all')",
        },
        text: {
            type: 'TEXT',
            notNull: true,
        },
        source: {
            type: 'summary_source',
            notNull: true,
        },
        fallback_reason: {
            type: 'VARCHAR(40)',
            check: "fallback_reason IN ('GEMINI_TIMEOUT', 'GEMINI_QUOTA_EXCEEDED', 'GEMINI_ERROR', 'GEMINI_OUTPUT_REJECTED', 'AI_SERVICE_UNAVAILABLE', 'NO_DATA')",
        },
        facts: {
            type: 'JSONB',
            notNull: true,
        },
        recommendations: {
            type: 'JSONB',
            notNull: true,
            default: pgm.func("'[]'::jsonb"),
            check: "jsonb_typeof(recommendations) = 'array' AND jsonb_array_length(recommendations) <= 3",
        },
        forecast_run_id: {
            type: 'UUID',
            references: '"forecast_runs"(id)',
            onDelete: 'SET NULL',
        },
        created_at: {
            type: 'TIMESTAMPTZ',
            notNull: true,
            default: pgm.func('now()'),
        },
    });

    pgm.addConstraint('summaries', 'summaries_period_check', {
        check: 'period_from <= period_to',
    });

    pgm.addConstraint('summaries', 'summaries_gemini_fallback_check', {
        check: "NOT (source = 'gemini' AND fallback_reason IS NOT NULL)",
    });

    pgm.createIndex('summaries', 'created_at', {
        name: 'summaries_created_at_idx',
        method: 'btree',
        order: 'DESC',
    });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
    pgm.dropTable('summaries');
    pgm.dropTable('forecast_points');
    pgm.dropTable('forecast_series');
    pgm.dropTable('forecast_runs');
    pgm.dropType('summary_source');
    pgm.dropType('forecast_series_status');
    pgm.dropType('forecast_series_type');
    pgm.dropType('forecast_granularity');
    pgm.dropType('forecast_run_status');
};
