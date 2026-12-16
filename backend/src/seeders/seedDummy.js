import 'dotenv/config';
import pool from '../config/db.js';

const keTitleCase = (str) =>
    String(str)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((kata) => kata.charAt(0).toUpperCase() + kata.slice(1).toLowerCase())
        .join(' ');

const DUMMY_ORDERS = [
    { order_date: '2026-01-05', motif: 'Parang Rusak', quantity: 12, customer_city: 'Yogyakarta' },
    { order_date: '2026-01-12', motif: 'Mega Mendung', quantity: 8, customer_city: 'Cirebon' },
    { order_date: '2026-01-20', motif: 'Kawung', quantity: 15, customer_city: 'Solo' },
    { order_date: '2026-02-03', motif: 'Sekar Jagad', quantity: 6, customer_city: 'Jakarta' },
    { order_date: '2026-02-14', motif: 'Sido Mukti', quantity: 20, customer_city: 'Semarang' },
    { order_date: '2026-02-22', motif: 'Truntum', quantity: 10, customer_city: 'Bandung' },
    { order_date: '2026-03-04', motif: 'Parang Rusak', quantity: 5, customer_city: 'Surabaya' },
    { order_date: '2026-03-18', motif: 'Mega Mendung', quantity: 14, customer_city: 'Bekasi' },
    { order_date: '2026-04-02', motif: 'Kawung', quantity: 9, customer_city: 'Yogyakarta' },
    { order_date: '2026-04-15', motif: 'Sido Mukti', quantity: 18, customer_city: 'Solo' },
];

const jalankanSeedDummy = async () => {
    if (process.env.ALLOW_DUMMY_SEED !== 'true') {
        console.error(
            'Dibatalkan: seed-dummy hanya boleh dijalankan jika ALLOW_DUMMY_SEED=true.\n'
            + 'Aktifkan dengan: ALLOW_DUMMY_SEED=true npm run seed-dummy (atau tambahkan ALLOW_DUMMY_SEED=true di .env).',
        );
        process.exitCode = 1;
        await pool.end();
        return;
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // 1. Seed orders dummy (idempoten berdasarkan order_date, motif, quantity, customer_city)
        let pesananBaru = 0;

        for (const item of DUMMY_ORDERS) {
            const motif = keTitleCase(item.motif);
            const customerCity = keTitleCase(item.customer_city);
            const cekRes = await client.query(
                `SELECT id FROM orders
                 WHERE order_date = $1
                   AND LOWER(motif) = LOWER($2)
                   AND quantity = $3
                   AND LOWER(customer_city) = LOWER($4)
                 LIMIT 1`,
                [item.order_date, motif, item.quantity, customerCity],
            );

            if (cekRes.rowCount === 0) {
                await client.query(
                    `INSERT INTO orders (order_date, motif, quantity, customer_city, data_source)
                     VALUES ($1, $2, $3, $4, 'dummy')`,
                    [item.order_date, motif, item.quantity, customerCity],
                );
                pesananBaru += 1;
            }
        }

        await client.query('COMMIT');

        console.log('Seed dummy selesai (ALLOW_DUMMY_SEED=true):');
        console.log(`- Orders baru ditambahkan  : ${pesananBaru} (total daftar dummy: ${DUMMY_ORDERS.length})`);
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Gagal menjalankan seed dummy:', err.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
};

jalankanSeedDummy();
