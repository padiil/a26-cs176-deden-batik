import 'dotenv/config';
import app from './app.js';
import { cekKoneksiDatabase } from './config/db.js';

const ENV_WAJIB = [
    'JWT_SECRET',
    'PGUSER',
    'PGPASSWORD',
    'PGHOST',
    'PGDATABASE',
    'PGPORT',
];

const envKosong = ENV_WAJIB.filter((kunci) => !process.env[kunci] || process.env[kunci].trim() === '');
if (envKosong.length > 0) {
    console.error(`Konfigurasi .env tidak lengkap. Variabel wajib belum diisi: ${envKosong.join(', ')}`);
    process.exit(1);
}

const host = process.env.HOST || 'localhost';
const port = process.env.PORT || '3000';

const mulai = async () => {
    try {
        await cekKoneksiDatabase();
    } catch (err) {
        console.error('Database gagal terhubung, server tidak dijalankan:', err.message);
        process.exit(1);
    }

    app.listen(port, () => {
        console.log(`Server running on http://${host}:${port}`);
    });
};

mulai();
