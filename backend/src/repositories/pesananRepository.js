import pool from '../config/db.js';

const SORT_MAP = {
    orderDate: 'order_date ASC, created_at ASC',
    '-orderDate': 'order_date DESC, created_at DESC',
    quantity: 'quantity ASC, order_date DESC',
    '-quantity': 'quantity DESC, order_date DESC',
    motif: 'motif ASC, order_date DESC',
    '-motif': 'motif DESC, order_date DESC',
    createdAt: 'created_at ASC',
    '-createdAt': 'created_at DESC',
};

const ORDER_SELECT_COLUMNS = `
    id,
    TO_CHAR(order_date, 'YYYY-MM-DD') AS order_date,
    motif,
    color,
    quantity,
    customer_city,
    note_ref,
    data_source,
    created_at,
    updated_at
`;

const mapRowKeOrder = (row) => ({
    id: row.id,
    orderDate: row.order_date,
    motif: row.motif,
    color: row.color ?? null,
    quantity: Number(row.quantity),
    customerCity: row.customer_city,
    noteRef: row.note_ref ?? null,
    dataSource: row.data_source,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
});

/**
 * Mengambil daftar orders dengan filter, sorting, dan paginasi.
 */
export const ambilDaftarOrders = async ({
    q,
    motif,
    customerCity,
    from,
    to,
    dataSource = 'all',
    sort,
    page = 1,
    limit = 20,
}) => {
    const kondisi = [];
    const values = [];

    if (q) {
        values.push(`%${q}%`);
        const idx = values.length;
        kondisi.push(
            `(motif ILIKE $${idx} OR COALESCE(color, '') ILIKE $${idx} OR customer_city ILIKE $${idx} OR COALESCE(note_ref, '') ILIKE $${idx})`
        );
    }

    if (motif) {
        values.push(motif);
        kondisi.push(`motif = $${values.length}`);
    }

    if (customerCity) {
        values.push(customerCity);
        kondisi.push(`customer_city = $${values.length}`);
    }

    if (from) {
        values.push(from);
        kondisi.push(`order_date >= $${values.length}::date`);
    }

    if (to) {
        values.push(to);
        kondisi.push(`order_date <= $${values.length}::date`);
    }

    if (dataSource === 'real' || dataSource === 'dummy') {
        values.push(dataSource);
        kondisi.push(`data_source = $${values.length}::data_source`);
    }

    const whereClause = kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const countRes = await pool.query({
        text: `SELECT COUNT(*)::int AS total FROM orders ${whereClause}`,
        values,
    });
    const totalItems = countRes.rows[0]?.total ?? 0;

    const dataValues = [...values];
    let orderBy;
    if (q && !sort) {
        dataValues.push(q);
        const qExactIdx = dataValues.length;
        orderBy = `CASE
            WHEN LOWER(motif) = LOWER($${qExactIdx}) THEN 0
            WHEN LEFT(LOWER(motif), CHAR_LENGTH($${qExactIdx})) = LOWER($${qExactIdx}) THEN 1
            ELSE 2
        END ASC, order_date DESC, created_at DESC`;
    } else {
        orderBy = SORT_MAP[sort] || SORT_MAP['-orderDate'];
    }

    dataValues.push(limit, offset);
    const dataRes = await pool.query({
        text: `SELECT ${ORDER_SELECT_COLUMNS}
               FROM orders
               ${whereClause}
               ORDER BY ${orderBy}
               LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`,
        values: dataValues,
    });

    return {
        items: dataRes.rows.map(mapRowKeOrder),
        totalItems,
    };
};

/**
 * Mengambil satu order berdasarkan UUID.
 */
export const ambilOrderById = async (id) => {
    const result = await pool.query({
        text: `SELECT ${ORDER_SELECT_COLUMNS} FROM orders WHERE id = $1::uuid`,
        values: [id],
    });
    return result.rows[0] ? mapRowKeOrder(result.rows[0]) : null;
};

/**
 * Menyimpan satu order baru ke tabel orders.
 */
export const tambahOrder = async ({
    orderDate,
    motif,
    color = null,
    quantity,
    customerCity,
    noteRef = null,
    dataSource = 'real',
}) => {
    const result = await pool.query({
        text: `INSERT INTO orders (order_date, motif, color, quantity, customer_city, note_ref, data_source)
               VALUES ($1::date, $2, $3, $4, $5, $6, $7::data_source)
               RETURNING ${ORDER_SELECT_COLUMNS}`,
        values: [orderDate, motif, color, quantity, customerCity, noteRef, dataSource],
    });
    return mapRowKeOrder(result.rows[0]);
};

/**
 * Memperbarui satu order berdasarkan UUID.
 */
export const ubahOrder = async (
    id,
    { orderDate, motif, color = null, quantity, customerCity, noteRef = null, dataSource = 'real' }
) => {
    const result = await pool.query({
        text: `UPDATE orders
               SET order_date = $1::date,
                   motif = $2,
                   color = $3,
                   quantity = $4,
                   customer_city = $5,
                   note_ref = $6,
                   data_source = $7::data_source
               WHERE id = $8::uuid
               RETURNING ${ORDER_SELECT_COLUMNS}`,
        values: [orderDate, motif, color, quantity, customerCity, noteRef, dataSource, id],
    });
    return result.rows[0] ? mapRowKeOrder(result.rows[0]) : null;
};

/**
 * Menghapus satu order berdasarkan UUID.
 */
export const hapusOrder = async (id) => {
    const result = await pool.query({
        text: 'DELETE FROM orders WHERE id = $1::uuid RETURNING id',
        values: [id],
    });
    return result.rows[0] ? { id: result.rows[0].id } : null;
};

/**
 * Mengambil nilai unik motif, customerCity, serta rentang tanggal min/max untuk filter & autocomplete.
 */
export const ambilOpsiOrders = async () => {
    const [motifRes, cityRes, rangeRes] = await Promise.all([
        pool.query("SELECT DISTINCT motif FROM orders WHERE motif IS NOT NULL AND TRIM(motif) <> '' ORDER BY motif ASC"),
        pool.query("SELECT DISTINCT customer_city FROM orders WHERE customer_city IS NOT NULL AND TRIM(customer_city) <> '' ORDER BY customer_city ASC"),
        pool.query(`SELECT
                        TO_CHAR(MIN(order_date), 'YYYY-MM-DD') AS min_date,
                        TO_CHAR(MAX(order_date), 'YYYY-MM-DD') AS max_date
                    FROM orders`),
    ]);

    return {
        motifs: motifRes.rows.map((r) => r.motif),
        customerCities: cityRes.rows.map((r) => r.customer_city),
        dateRange: {
            min: rangeRes.rows[0]?.min_date ?? null,
            max: rangeRes.rows[0]?.max_date ?? null,
        },
    };
};

/**
 * Bulk insert banyak baris order valid dalam satu transaksi.
 */
export const simpanBanyakOrders = async (rows) => {
    if (!rows || rows.length === 0) return 0;

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const CHUNK_SIZE = 500;
        let totalInserted = 0;

        for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
            const chunk = rows.slice(start, start + CHUNK_SIZE);
            const placeholders = [];
            const values = [];

            chunk.forEach((item, idx) => {
                const base = idx * 7;
                placeholders.push(
                    `($${base + 1}::date, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::data_source)`
                );
                values.push(
                    item.orderDate,
                    item.motif,
                    item.color,
                    item.quantity,
                    item.customerCity,
                    item.noteRef,
                    item.dataSource
                );
            });

            const res = await client.query({
                text: `INSERT INTO orders (order_date, motif, color, quantity, customer_city, note_ref, data_source)
                       VALUES ${placeholders.join(', ')}`,
                values,
            });
            totalInserted += res.rowCount ?? chunk.length;
        }

        await client.query('COMMIT');
        return totalInserted;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};
