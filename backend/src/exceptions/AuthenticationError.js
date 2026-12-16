import { ClientError } from './ClientError.js';

/**
 * Dilempar ketika autentikasi gagal (HTTP 401).
 * Contoh: username atau password salah saat login.
 */
export class AuthenticationError extends ClientError {
    /**
     * @param {string} message - Pesan error (default: 'Autentikasi gagal').
     * @param {string} code - Kode error sesuai kontrak API (default: 'INVALID_CREDENTIALS').
     */
    constructor(message = 'Autentikasi gagal', code = 'INVALID_CREDENTIALS') {
        super(message, 401);
        this.name = 'AuthenticationError';
        this.code = code;
    }
}
