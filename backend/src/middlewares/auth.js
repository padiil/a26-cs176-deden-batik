import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import { isTokenRevoked } from '../services/authService.js';
import { kirimErrorKontrak } from './errorHandler.js';

/**
 * Middleware verifikasi JWT Bearer.
 * Memeriksa kevalidan token, pencabutan logout, password_changed_at, dan must_change_password.
 */
export const verifikasiTokenKontrak = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
        return kirimErrorKontrak(res, 401, 'UNAUTHORIZED', 'Silakan login terlebih dahulu.');
    }

    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
        if (isTokenRevoked(token)) {
            return kirimErrorKontrak(res, 401, 'UNAUTHORIZED', 'Sesi telah berakhir. Silakan login kembali.');
        }
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return kirimErrorKontrak(res, 401, 'TOKEN_EXPIRED', 'Sesi berakhir. Silakan login kembali.');
        }
        return kirimErrorKontrak(res, 401, 'UNAUTHORIZED', 'Silakan login terlebih dahulu.');
    }

    try {
        const result = await pool.query(
            'SELECT id, username, display_name, must_change_password, password_changed_at FROM admins WHERE id = $1',
            [payload.id]
        );
        const admin = result.rows[0];
        if (!admin) {
            return kirimErrorKontrak(res, 401, 'UNAUTHORIZED', 'Silakan login terlebih dahulu.');
        }

        const changedAtSec = Math.floor(new Date(admin.password_changed_at).getTime() / 1000);
        if (typeof payload.iat !== 'number' || payload.iat < changedAtSec) {
            return kirimErrorKontrak(res, 401, 'UNAUTHORIZED', 'Sesi telah berakhir. Silakan login kembali.');
        }

        if (admin.must_change_password && req.path !== '/auth/me' && req.path !== '/auth/password') {
            return kirimErrorKontrak(
                res,
                403,
                'PASSWORD_CHANGE_REQUIRED',
                'Anda harus mengganti kata sandi terlebih dahulu.'
            );
        }

        req.penggunaLogin = {
            ...payload,
            username: admin.username,
            displayName: admin.display_name || admin.username,
            mustChangePassword: Boolean(admin.must_change_password),
        };
        req.accessToken = token;
        return next();
    } catch (err) {
        return next(err);
    }
};

/**
 * Middleware sederhana verifikasi JWT Bearer (legacy).
 */
export const verifikasiToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
        return res.status(401).json({
            status: 'gagal',
            pesan: 'Akses ditolak. Token autentikasi tidak ditemukan.',
        });
    }

    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        req.penggunaLogin = payload;
        return next();
    } catch (err) {
        const pesan = err.name === 'TokenExpiredError'
            ? 'Sesi telah berakhir. Silakan login kembali.'
            : 'Token tidak valid. Silakan login kembali.';

        return res.status(401).json({ status: 'gagal', pesan });
    }
};
