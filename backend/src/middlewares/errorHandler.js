import { AuthenticationError } from '../exceptions/AuthenticationError.js';

/**
 * Error terstruktur untuk endpoint kontrak (/dashboard, /forecast, /summary, /orders, /auth).
 */
export class KontrakError extends Error {
    constructor(statusCode, code, message, details = undefined) {
        super(message);
        this.name = 'KontrakError';
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}

/**
 * Mengirim respons error sesuai envelope kontrak backend.openapi.yaml.
 */
export const kirimErrorKontrak = (res, statusCode, code, message, details = undefined) => {
    const error = { code, message };
    if (details && details.length > 0) {
        error.details = details;
    }
    return res.status(statusCode).json({ success: false, error });
};

const tanganiMulterError = (err, res) => {
    if (err.code === 'LIMIT_FILE_SIZE') {
        return kirimErrorKontrak(res, 413, 'FILE_TOO_LARGE', 'Ukuran file maksimal 2 MB.');
    }
    return kirimErrorKontrak(res, 400, 'VALIDATION_ERROR', 'File unggahan tidak valid. Pastikan menggunakan field "file".');
};

/**
 * Error handler lokal untuk sub-router terproteksi.
 */
// eslint-disable-next-line no-unused-vars
export const errorHandlerKontrak = (err, req, res, next) => {
    if (err instanceof KontrakError) {
        return kirimErrorKontrak(res, err.statusCode, err.code, err.message, err.details);
    }

    if (err.name === 'MulterError') {
        return tanganiMulterError(err, res);
    }

    if (err.code === 'AI_SERVICE_UNAVAILABLE' || err.code === 'AI_SERVICE_TIMEOUT') {
        return kirimErrorKontrak(res, err.statusCode || 503, err.code, err.message);
    }

    console.error('Agregasi route error:', err.message);
    return kirimErrorKontrak(
        res,
        err.statusCode && err.statusCode < 500 ? err.statusCode : 500,
        err.statusCode && err.statusCode < 500 ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR',
        err.statusCode && err.statusCode < 500 ? err.message : 'Terjadi kesalahan pada server.'
    );
};

/**
 * Handler untuk route yang tidak ditemukan (404).
 */
export const notFoundHandler = (req, res) => {
    return kirimErrorKontrak(res, 404, 'NOT_FOUND', 'Rute tidak ditemukan.');
};

const PG_KONEKSI_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EAI_AGAIN',
    '57P01',
    '57P02',
    '57P03',
    '08000',
    '08001',
    '08003',
    '08004',
    '08006',
]);

const PG_INPUT_CODES = new Set(['22003', '22P02', '22007', '22008', '23514']);

/**
 * Error handler global Express.
 */
// eslint-disable-next-line no-unused-vars
export const globalErrorHandler = (err, req, res, next) => {
    const pgCode = err.code ?? err.errors?.[0]?.code;
    const msg = err.message ?? '';

    const isPgConnectionError =
        PG_KONEKSI_CODES.has(pgCode) ||
        /timeout exceeded when trying to connect|Connection terminated unexpectedly|Query read timeout/i.test(msg);

    if (isPgConnectionError) {
        console.error('Database error:', msg || pgCode);
        return kirimErrorKontrak(res, 503, 'INTERNAL_ERROR', 'Layanan database sedang tidak tersedia. Silakan coba lagi nanti.');
    }

    if (PG_INPUT_CODES.has(pgCode)) {
        console.error('Database input error:', pgCode, msg);
        return kirimErrorKontrak(res, 400, 'VALIDATION_ERROR', 'Data yang dikirim tidak valid atau di luar batas yang diizinkan.');
    }

    if (err.type === 'entity.parse.failed') {
        return kirimErrorKontrak(res, 400, 'VALIDATION_ERROR', 'Format JSON pada body request tidak valid.');
    }

    if (err.name === 'MulterError') {
        return tanganiMulterError(err, res);
    }

    if (err instanceof AuthenticationError) {
        return kirimErrorKontrak(res, err.statusCode, err.code || 'INVALID_CREDENTIALS', err.message);
    }

    console.error('Unhandled error:', msg);
    const statusCode = err.statusCode ?? err.status ?? 500;
    const message = statusCode >= 500
        ? 'Terjadi kesalahan pada server.'
        : msg;
    const code = err.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR');
    if (statusCode === 429 && err.retryAfter !== undefined) {
        res.setHeader('Retry-After', String(err.retryAfter));
    }
    return kirimErrorKontrak(res, statusCode, code, message, err.details);
};
