import { ClientError } from './ClientError.js';

/**
 * Dilempar ketika resource yang dicari tidak ditemukan (HTTP 404).
 * Contoh: pesanan dengan ID tertentu tidak ada di database.
 */
export class NotFoundError extends ClientError {
    /**
     * @param {string} message - Pesan error (default: 'Resource tidak ditemukan').
     */
    constructor(message = 'Resource tidak ditemukan') {
        super(message, 404);
        this.name = 'NotFoundError';
    }
}
