import { ClientError } from './ClientError.js';

/**
 * Dilempar ketika data bertentangan / sudah ada di database (HTTP 409).
 * Contoh: menambahkan atau mengubah pesanan menjadi data yang sudah ada.
 */
export class ConflictError extends ClientError {
    /**
     * @param {string} message - Pesan error (default: 'Data sudah ada.').
     */
    constructor(message = 'Data sudah ada.') {
        super(message, 409);
        this.name = 'ConflictError';
    }
}
