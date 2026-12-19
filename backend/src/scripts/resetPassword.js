import 'dotenv/config';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import bcrypt from 'bcrypt';
import pool from '../config/db.js';

const parseArgs = (argv) => {
    const args = { username: null, password: null, displayName: null };
    const positional = [];

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--username' || arg === '-u') {
            args.username = argv[i + 1] ?? null;
            i += 1;
        } else if (arg === '--password' || arg === '-p') {
            args.password = argv[i + 1] ?? null;
            i += 1;
        } else if (arg === '--display-name' || arg === '-d') {
            args.displayName = argv[i + 1] ?? null;
            i += 1;
        } else if (!arg.startsWith('-')) {
            positional.push(arg);
        }
    }

    if (!args.username && positional[0]) {
        args.username = positional[0];
    }
    if (!args.password && positional[1]) {
        args.password = positional[1];
    }

    return args;
};

const main = async () => {
    const parsed = parseArgs(process.argv.slice(2));
    let { username, password, displayName } = parsed;

    if (!username || !password) {
        const rl = readline.createInterface({ input, output });
        try {
            if (!username) {
                const ans = await rl.question('Username admin [admin]: ');
                username = ans.trim() || 'admin';
            }
            if (!password) {
                const ans = await rl.question('Kata sandi baru (minimal 8 karakter): ');
                password = ans;
            }
        } finally {
            rl.close();
        }
    }

    username = username.trim();
    if (!username || username.length > 40) {
        console.error('Username tidak valid (wajib diisi, maksimal 40 karakter).');
        process.exitCode = 1;
        await pool.end();
        return;
    }

    if (!password || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        console.error('Kata sandi harus 8 karakter sampai maksimal 72 byte.');
        process.exitCode = 1;
        await pool.end();
        return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const namaTampil = (displayName && displayName.trim()) || 'Admin Deden Batik';

    try {
        const result = await pool.query(
            `INSERT INTO admins (username, display_name, password_hash, must_change_password, password_changed_at)
             VALUES ($1, $2, $3, true, NOW())
             ON CONFLICT (username) DO UPDATE
               SET password_hash = EXCLUDED.password_hash,
                   must_change_password = true,
                   password_changed_at = NOW()
             RETURNING id, username, display_name, must_change_password`,
            [username, namaTampil, passwordHash]
        );

        const admin = result.rows[0];
        console.log(`Akun admin "${admin.username}" berhasil dibuat/direset (must_change_password=${admin.must_change_password}).`);
        console.log('Admin wajib mengganti kata sandi lewat PUT /api/v1/auth/password setelah login.');
    } catch (err) {
        console.error('Gagal mereset akun admin:', err.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
};

main();
