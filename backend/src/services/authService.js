import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import { AuthenticationError } from '../exceptions/AuthenticationError.js';
import { KontrakError } from '../middlewares/errorHandler.js';
import {
    cariUserBerdasarkanEmail,
    simpanTokenReset,
    hanguskanTokenAktifUser,
    cariTokenValidBerdasarkanHash,
    tandaiTokenTerpakai,
    ubahPasswordUser,
    hapusTokenKedaluwarsa,
} from '../repositories/adminRepository.js';
import { kirimEmailResetSandi } from './emailService.js';

/**
 * Membuat accessToken JWT, expiresAt, dan objek user untuk respons autentikasi.
 */
const buatResponAuth = (user) => {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET belum di-set di .env');
    }

    const payload = { id: user.id, username: user.username };
    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });

    const decoded = jwt.decode(accessToken);
    const expiresAt = decoded?.exp
        ? new Date(decoded.exp * 1000).toISOString()
        : null;

    return {
        accessToken,
        expiresAt,
        user: {
            username: user.username,
            displayName: user.display_name || user.username,
            mustChangePassword: Boolean(user.must_change_password),
        },
    };
};

/**
 * Mencari user berdasarkan username, memverifikasi password, lalu membuat JWT.
 */
export const loginAdmin = async (username, password) => {
    const result = await pool.query(
        'SELECT id, username, display_name, password_hash, must_change_password FROM admins WHERE username = $1',
        [username]
    );

    const user = result.rows[0];

    const passwordCocok = user
        ? await bcrypt.compare(password, user.password_hash)
        : false;

    if (!passwordCocok || !user) {
        throw new AuthenticationError('Username atau password salah.', 'INVALID_CREDENTIALS');
    }

    return buatResponAuth(user);
};

/**
 * Mengambil profil admin aktif berdasarkan ID dari token JWT.
 */
export const ambilProfilAdmin = async (userId) => {
    const result = await pool.query(
        'SELECT username, display_name, must_change_password FROM admins WHERE id = $1',
        [userId]
    );
    const user = result.rows[0];
    if (!user) {
        throw new AuthenticationError('Silakan login terlebih dahulu.', 'UNAUTHORIZED');
    }
    return {
        username: user.username,
        displayName: user.display_name || user.username,
        mustChangePassword: Boolean(user.must_change_password),
    };
};

/**
 * Mengubah kata sandi admin yang sedang login (PUT /auth/password).
 * Memverifikasi kata sandi lama, memperbarui hash, menonaktifkan must_change_password,
 * memperbarui password_changed_at sehingga token lama otomatis ditolak, lalu menerbitkan token baru.
 */
export const ubahSandiAdmin = async (adminId, currentPassword, newPassword) => {
    const result = await pool.query(
        'SELECT id, password_hash FROM admins WHERE id = $1',
        [adminId]
    );
    const admin = result.rows[0];
    if (!admin) {
        throw new AuthenticationError('Silakan login terlebih dahulu.', 'UNAUTHORIZED');
    }

    const cocok = await bcrypt.compare(currentPassword, admin.password_hash);
    if (!cocok) {
        throw new KontrakError(
            400,
            'VALIDATION_ERROR',
            'Password lama salah.',
            [{ field: 'currentPassword', message: 'Password lama salah.' }]
        );
    }

    if (newPassword === currentPassword) {
        throw new KontrakError(
            400,
            'VALIDATION_ERROR',
            'Kata sandi baru tidak boleh sama dengan kata sandi lama.',
            [{ field: 'newPassword', message: 'Kata sandi baru tidak boleh sama dengan kata sandi lama.' }]
        );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updateResult = await pool.query(
        `UPDATE admins
         SET password_hash = $1,
             must_change_password = false,
             password_changed_at = NOW()
         WHERE id = $2
         RETURNING id, username, display_name, must_change_password`,
        [passwordHash, adminId]
    );

    return buatResponAuth(updateResult.rows[0]);
};

// Penyimpanan sementara token JWT yang sudah di-logout (token -> timestamp kedaluwarsa ms)
const revokedTokens = new Map();

const bersihkanTokenKedaluwarsa = () => {
    const sekarang = Date.now();
    for (const [token, expiresAtMs] of revokedTokens.entries()) {
        if (expiresAtMs <= sekarang) {
            revokedTokens.delete(token);
        }
    }
};

/**
 * Mencabut token JWT admin agar tidak dapat digunakan lagi setelah logout.
 */
export const logoutAdmin = (token, expSeconds) => {
    if (!token) return;
    bersihkanTokenKedaluwarsa();
    const expiresAtMs = expSeconds
        ? expSeconds * 1000
        : Date.now() + 8 * 60 * 60 * 1000;
    revokedTokens.set(token, expiresAtMs);
};

/**
 * Memeriksa apakah token JWT sudah dicabut melalui logout.
 */
export const isTokenRevoked = (token) => {
    if (!token || !revokedTokens.has(token)) {
        return false;
    }
    const expiresAtMs = revokedTokens.get(token);
    if (expiresAtMs <= Date.now()) {
        revokedTokens.delete(token);
        return false;
    }
    return true;
};

// [DINONAKTIFKAN v0.2.0] Lupa kata sandi diganti menjadi npm run reset-password oleh pengelola
// /**
//  * Memproses permintaan lupa kata sandi.
//  * Jika email terdaftar milik admin, membuat token sekali pakai, menyimpan hash SHA-256 ke DB,
//  * menghanguskan token aktif sebelumnya, dan mengirim tautan reset ke email.
//  * Tidak membocorkan apakah email terdaftar atau tidak.
//  */
// export const requestLupaSandi = async (email) => {
//     await hapusTokenKedaluwarsa();
//
//     const user = await cariUserBerdasarkanEmail(email);
//     if (!user) {
//         return;
//     }
//
//     const token = crypto.randomBytes(32).toString('hex');
//     const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
//     const expiresMinutes = Math.max(1, Number(process.env.RESET_TOKEN_EXPIRES_MINUTES) || 15);
//     const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);
//
//     const client = await pool.connect();
//     try {
//         await client.query('BEGIN');
//         await hanguskanTokenAktifUser(user.id, client);
//         await simpanTokenReset({ userId: user.id, tokenHash, expiresAt }, client);
//         await client.query('COMMIT');
//     } catch (err) {
//         await client.query('ROLLBACK');
//         throw err;
//     } finally {
//         client.release();
//     }
//
//     const baseUrl = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || '').replace(/\/+$/, '');
//     const resetLink = `${baseUrl}/atur-ulang-sandi?token=${token}`;
//
//     kirimEmailResetSandi({
//         to: user.email,
//         username: user.username,
//         resetLink,
//         expiresMinutes,
//     }).catch((err) => {
//         console.error('Gagal mengirim email reset kata sandi:', err.message);
//     });
// };
//
// /**
//  * Memvalidasi token reset, menyimpan kata sandi baru (bcrypt), lalu mematikan token.
//  */
// export const aturUlangSandi = async (token, passwordBaru) => {
//     const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
//     const passwordHash = await bcrypt.hash(passwordBaru, 10);
//
//     const client = await pool.connect();
//     try {
//         await client.query('BEGIN');
//
//         const resetRow = await cariTokenValidBerdasarkanHash(tokenHash, client);
//         if (!resetRow) {
//             throw new KontrakError(
//                 400,
//                 'VALIDATION_ERROR',
//                 'Token atur ulang kata sandi tidak valid atau sudah kedaluwarsa.',
//                 [{ field: 'token', message: 'Token tidak valid atau sudah kedaluwarsa.' }]
//             );
//         }
//
//         const ditandai = await tandaiTokenTerpakai(resetRow.id, client);
//         if (!ditandai) {
//             throw new KontrakError(
//                 400,
//                 'VALIDATION_ERROR',
//                 'Token atur ulang kata sandi sudah pernah digunakan.',
//                 [{ field: 'token', message: 'Token sudah pernah digunakan.' }]
//             );
//         }
//
//         await ubahPasswordUser(resetRow.user_id, passwordHash, client);
//         await hanguskanTokenAktifUser(resetRow.user_id, client);
//
//         await client.query('COMMIT');
//     } catch (err) {
//         await client.query('ROLLBACK');
//         throw err;
//     } finally {
//         client.release();
//     }
// };
