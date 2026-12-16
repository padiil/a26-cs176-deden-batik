/**
 * Base class untuk semua error yang disebabkan oleh kesalahan client (4xx).
 * Semua custom exception di folder ini harus extend class ini.
 */
export class ClientError extends Error {
    /**
     * @param {string} message - Pesan error yang akan dikembalikan ke client.
     * @param {number} statusCode - HTTP status code (default 400).
     */
    constructor(message, statusCode = 400) {
        super(message);
        this.name = 'ClientError';
        this.statusCode = statusCode;
    }
}
