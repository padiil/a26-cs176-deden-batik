import pg from 'pg';
import 'dotenv/config';

const { Pool, types } = pg;

// Pertahankan tipe DATE PostgreSQL (OID 1082) sebagai string YYYY-MM-DD tanpa jam/zona waktu
types.setTypeParser(1082, (val) => val);
const pool = new Pool({
    user: process.env.PGUSER,
    host: process.env.PGHOST,
    database: process.env.PGDATABASE,
    password: process.env.PGPASSWORD,
    port: process.env.PGPORT,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
});

pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
});

export const cekKoneksiDatabase = async () => {
    const client = await pool.connect();
    client.release();
    console.log('Database sukses terhubung');
};

export default pool;