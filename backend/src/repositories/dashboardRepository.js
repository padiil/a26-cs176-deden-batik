import pool from '../config/db.js';

/**
 * Menyusun klausa filter data_source jika bernilai 'real' atau 'dummy'.
 */
export const filterDataSourceClause = (dataSource, alias = 'p', values = []) => {
    if (dataSource === 'real' || dataSource === 'dummy') {
        values.push(dataSource);
        return `${alias}.data_source = $${values.length}`;
    }
    return null;
};

/**
 * Mengambil rentang tanggal min/max dari tabel orders (opsional filter data_source).
 */
export const ambilRentangTanggalPesanan = async (dataSource = 'all') => {
    const values = [];
    const dsClause = filterDataSourceClause(dataSource, 'o', values);
    const whereClause = dsClause ? `WHERE ${dsClause}` : '';

    const result = await pool.query({
        text: `SELECT
                   TO_CHAR(MIN(o.order_date), 'YYYY-MM-DD') AS min_date,
                   TO_CHAR(MAX(o.order_date), 'YYYY-MM-DD') AS max_date
               FROM orders o
               ${whereClause}`,
        values,
    });
    return result.rows[0] ?? { min_date: null, max_date: null };
};

/**
 * Mengambil seluruh data agregasi dashboard dari tabel orders.
 */
export const ambilAgregasiDashboard = async ({ from, to, dataSource = 'all' }) => {
    const values = [from, to];
    const kondisi = ['o.order_date >= $1::date', 'o.order_date <= $2::date'];
    const dsClause = filterDataSourceClause(dataSource, 'o', values);
    if (dsClause) {
        kondisi.push(dsClause);
    }
    const whereClause = `WHERE ${kondisi.join(' AND ')}`;

    const [ringkasanRes, motifRes, kotaRes, trenRes] = await Promise.all([
        pool.query({
            text: `SELECT
                       COALESCE(SUM(o.quantity), 0)::int AS total_quantity,
                       COUNT(*)::int AS total_order_lines,
                       (COUNT(DISTINCT o.note_ref) + COUNT(*) FILTER (WHERE o.note_ref IS NULL))::int AS total_notes,
                       COUNT(*) FILTER (WHERE o.data_source = 'real')::int AS real_count,
                       COUNT(*) FILTER (WHERE o.data_source = 'dummy')::int AS dummy_count
                   FROM orders o
                   ${whereClause}`,
            values,
        }),
        pool.query({
            text: `SELECT
                       o.motif AS motif,
                       SUM(o.quantity)::int AS quantity,
                       COUNT(*)::int AS order_lines
                   FROM orders o
                   ${whereClause}
                   GROUP BY o.motif
                   ORDER BY quantity DESC, o.motif ASC`,
            values,
        }),
        pool.query({
            text: `SELECT
                       o.customer_city AS customer_city,
                       SUM(o.quantity)::int AS quantity,
                       COUNT(*)::int AS order_lines
                   FROM orders o
                   ${whereClause}
                   GROUP BY o.customer_city
                   ORDER BY quantity DESC, o.customer_city ASC`,
            values,
        }),
        pool.query({
            text: `SELECT
                       TO_CHAR(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
                       SUM(o.quantity)::int AS quantity,
                       COUNT(*)::int AS order_lines
                   FROM orders o
                   ${whereClause}
                   GROUP BY 1
                   ORDER BY 1 ASC`,
            values,
        }),
    ]);

    return {
        ringkasan: ringkasanRes.rows[0],
        motifs: motifRes.rows,
        cities: kotaRes.rows,
        monthlyTrend: trenRes.rows,
    };
};
