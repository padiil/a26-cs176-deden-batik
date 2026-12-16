import pool from '../config/db.js';
import { filterDataSourceClause } from './dashboardRepository.js';

export const ambilDatasetVersion = async () => {
    const result = await pool.query('SELECT version::bigint AS version FROM dataset_state WHERE id = 1');
    return Number(result.rows[0]?.version ?? 0);
};

/**
 * Mengambil total kuantitas per motif sepanjang riwayat untuk menentukan top 5 motif.
 */
export const ambilRankingMotifSepanjangRiwayat = async (dataSource = 'real') => {
    const values = [];
    const dsClause = filterDataSourceClause(dataSource, 'o', values);
    const whereClause = dsClause ? `WHERE ${dsClause}` : '';

    const result = await pool.query({
        text: `SELECT
                   o.motif AS motif,
                   SUM(o.quantity)::bigint AS total_quantity
               FROM orders o
               ${whereClause}
               GROUP BY o.motif
               ORDER BY total_quantity DESC, o.motif ASC`,
        values,
    });
    return result.rows;
};

/**
 * Mengambil agregasi kuantitas per motif per periode (month: YYYY-MM atau week: IYYY-"W"IW).
 */
export const ambilHistoriPesananPerMotif = async (granularity = 'month', dataSource = 'real') => {
    const dateFormat = granularity === 'week' ? 'IYYY-"W"IW' : 'YYYY-MM';
    const values = [dateFormat];
    const dsClause = filterDataSourceClause(dataSource, 'o', values);
    const whereClause = dsClause ? `WHERE ${dsClause}` : '';

    const result = await pool.query({
        text: `SELECT
                   TO_CHAR(o.order_date, $1) AS period,
                   o.motif AS motif,
                   SUM(o.quantity)::int AS quantity
               FROM orders o
               ${whereClause}
               GROUP BY 1, o.motif
               ORDER BY 1 ASC`,
        values,
    });
    return result.rows;
};

export const ambilForecastRunTerbaru = async (granularity = 'month') => {
    const result = await pool.query({
        text: `SELECT
                   id,
                   status,
                   granularity,
                   source_data_version::bigint AS source_data_version,
                   model_name,
                   model_version,
                   interval_method,
                   horizon,
                   last_actual_period,
                   created_at,
                   finished_at
               FROM forecast_runs
               WHERE status = 'succeeded' AND granularity = $1::forecast_granularity
               ORDER BY created_at DESC
               LIMIT 1`,
        values: [granularity],
    });
    return result.rows[0] ?? null;
};

export const cekForecastSedangBerjalan = async () => {
    const result = await pool.query(
        `SELECT id FROM forecast_runs WHERE status = 'running' LIMIT 1`
    );
    return result.rows.length > 0;
};

export const buatForecastRun = async ({ granularity, sourceDataVersion, horizon }) => {
    const result = await pool.query({
        text: `INSERT INTO forecast_runs (status, granularity, source_data_version, horizon)
               VALUES ('running', $1::forecast_granularity, $2, $3)
               RETURNING id`,
        values: [granularity, sourceDataVersion, horizon],
    });
    return result.rows[0].id;
};

export const selesaikanForecastRunSukses = async ({
    runId,
    modelName,
    modelVersion,
    intervalMethod,
    lastActualPeriod,
    seriesList,
}) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        for (const series of seriesList) {
            await client.query({
                text: `INSERT INTO forecast_series (run_id, series_id, label, type, status, points_available)
                       VALUES ($1, $2, $3, $4::forecast_series_type, $5::forecast_series_status, $6)`,
                values: [
                    runId,
                    series.seriesId,
                    series.label,
                    series.type,
                    series.status,
                    series.pointsAvailable,
                ],
            });

            for (const pt of series.forecast) {
                await client.query({
                    text: `INSERT INTO forecast_points (run_id, series_id, period, value, lower, upper)
                           VALUES ($1, $2, $3, $4, $5, $6)`,
                    values: [runId, series.seriesId, pt.period, pt.value, pt.lower, pt.upper],
                });
            }
        }

        await client.query({
            text: `UPDATE forecast_runs
                   SET status = 'succeeded',
                       model_name = $2,
                       model_version = $3,
                       interval_method = $4,
                       last_actual_period = $5,
                       finished_at = now()
                   WHERE id = $1`,
            values: [runId, modelName, modelVersion, intervalMethod, lastActualPeriod],
        });

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

export const tandaiForecastRunGagal = async (runId, errorCode) => {
    await pool.query({
        text: `UPDATE forecast_runs
               SET status = 'failed',
                   error_code = $2,
                   finished_at = now()
               WHERE id = $1`,
        values: [runId, errorCode],
    });
};

export const ambilDetailForecastRun = async (runId, seriesId = null) => {
    const seriesValues = [runId];
    let seriesWhere = 'WHERE run_id = $1';
    if (seriesId) {
        seriesValues.push(seriesId);
        seriesWhere += ' AND series_id = $2';
    }

    const seriesRes = await pool.query({
        text: `SELECT series_id, label, type, status, points_available
               FROM forecast_series
               ${seriesWhere}
               ORDER BY
                   CASE type WHEN 'motif' THEN 1 WHEN 'other' THEN 2 ELSE 3 END,
                   series_id ASC`,
        values: seriesValues,
    });

    if (seriesRes.rows.length === 0) {
        return [];
    }

    const pointsValues = [runId];
    let pointsWhere = 'WHERE run_id = $1';
    if (seriesId) {
        pointsValues.push(seriesId);
        pointsWhere += ' AND series_id = $2';
    }

    const pointsRes = await pool.query({
        text: `SELECT series_id, period, value, lower, upper
               FROM forecast_points
               ${pointsWhere}
               ORDER BY period ASC`,
        values: pointsValues,
    });

    const pointsMap = new Map();
    for (const pt of pointsRes.rows) {
        if (!pointsMap.has(pt.series_id)) {
            pointsMap.set(pt.series_id, []);
        }
        pointsMap.get(pt.series_id).push({
            period: pt.period,
            value: pt.value,
            lower: pt.lower,
            upper: pt.upper,
        });
    }

    return seriesRes.rows.map((s) => ({
        seriesId: s.series_id,
        label: s.label,
        type: s.type,
        status: s.status,
        pointsAvailable: s.points_available,
        forecast: pointsMap.get(s.series_id) ?? [],
    }));
};
