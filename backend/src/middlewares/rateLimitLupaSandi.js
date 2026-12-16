import { TooManyRequestsError } from '../exceptions/TooManyRequestsError.js';

// ─────────────────────────────────────────────────────────────────────────────
// MIDDLEWARE: Pembatasan permintaan lupa kata sandi (per email & per IP)
// ─────────────────────────────────────────────────────────────────────────────

const WINDOW_MS = 15 * 60 * 1000; // 15 menit
const MAKS_PER_EMAIL = 3;
const MAKS_PER_IP = 10;

const catatanEmail = new Map();
const catatanIp = new Map();

/**
 * Memeriksa dan menambah hitungan permintaan pada suatu store dalam jendela waktu tetap.
 * @param {Map<string, { count: number, resetAt: number }>} store
 * @param {string} key
 * @param {number} limit
 * @param {number} now
 * @returns {number|null} Sisa waktu tunggu (detik) jika melebihi batas, atau null jika masih diizinkan.
 */
const cekDanCatat = (store, key, limit, now) => {
    const entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
        store.set(key, { count: 1, resetAt: now + WINDOW_MS });
        return null;
    }

    entry.count += 1;
    if (entry.count > limit) {
        return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    }

    return null;
};

/**
 * Menghapus entri yang sudah kedaluwarsa agar penggunaan memori tetap terjaga.
 * @param {Map<string, { count: number, resetAt: number }>} store
 * @param {number} now
 */
const bersihkanKedaluwarsa = (store, now) => {
    for (const [k, v] of store.entries()) {
        if (v.resetAt <= now) {
            store.delete(k);
        }
    }
};

/**
 * Membatasi permintaan POST /auth/lupa-sandi per email (maks 3 / 15 menit)
 * dan per IP (maks 10 / 15 menit), terlepas dari apakah email terdaftar atau tidak.
 * Melempar TooManyRequestsError (429) dengan retryAfter jika batas terlampaui.
 */
export const batasiPermintaanLupaSandi = (req, _res, next) => {
    const now = Date.now();
    if (catatanEmail.size > 1000) bersihkanKedaluwarsa(catatanEmail, now);
    if (catatanIp.size > 1000) bersihkanKedaluwarsa(catatanIp, now);

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const retryAfterIp = cekDanCatat(catatanIp, ip, MAKS_PER_IP, now);

    const rawEmail = req.body && typeof req.body === 'object' ? req.body.email : undefined;
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    const retryAfterEmail = email ? cekDanCatat(catatanEmail, email, MAKS_PER_EMAIL, now) : null;

    const retryAfter = retryAfterEmail ?? retryAfterIp;
    if (retryAfter !== null) {
        const err = new TooManyRequestsError(
            'Terlalu banyak permintaan atur ulang kata sandi. Silakan coba lagi nanti.',
            retryAfter
        );
        err.code = 'TOO_MANY_REQUESTS';
        return next(err);
    }

    return next();
};
