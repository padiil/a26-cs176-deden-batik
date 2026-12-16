import { ClientError } from './ClientError.js';

/**
 * Dilempar ketika client melebihi batas permintaan (HTTP 429).
 * Menyertakan retryAfter (dalam detik) untuk memberi tahu kapan client boleh mencoba lagi.
 */
export class TooManyRequestsError extends ClientError {
    /**
     * @param {string} message - Pesan error.
     * @param {number} retryAfter - Waktu tunggu dalam detik sebelum mencoba lagi.
     */
    constructor(message = 'Terlalu banyak permintaan. Silakan coba lagi nanti.', retryAfter = 900) {
        super(message, 429);
        this.name = 'TooManyRequestsError';
        this.retryAfter = retryAfter;
    }
}
