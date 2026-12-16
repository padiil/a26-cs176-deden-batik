import { createRequire } from 'module';
import pool from '../config/db.js';

const require = createRequire(import.meta.url);
const { version } = require('../../package.json');

const AI_HEALTH_TIMEOUT_MS = 3000;

const cekStatusDatabase = async () => {
    try {
        await pool.query('SELECT 1');
        return 'ok';
    } catch {
        return 'down';
    }
};

const cekStatusAiService = async () => {
    const baseUrl = process.env.AI_SERVICE_URL?.trim();
    if (!baseUrl) {
        return 'down';
    }

    const url = `${baseUrl.replace(/\/+$/, '')}/health`;
    const headers = {};
    if (process.env.AI_SERVICE_KEY?.trim()) {
        headers['X-API-Key'] = process.env.AI_SERVICE_KEY.trim();
    }

    try {
        const response = await fetch(url, {
            method: 'GET',
            headers,
            signal: AbortSignal.timeout(AI_HEALTH_TIMEOUT_MS),
        });
        return response.ok ? 'ok' : 'down';
    } catch (err) {
        if (err.name === 'TimeoutError' || err.name === 'AbortError') {
            return 'timeout';
        }
        return 'down';
    }
};

/**
 * Mengecek status kesehatan API, database, dan layanan AI beserta versi back-end.
 */
export const cekKesehatanLayanan = async () => {
    const [database, aiService] = await Promise.all([
        cekStatusDatabase(),
        cekStatusAiService(),
    ]);

    return {
        api: 'ok',
        database,
        aiService,
        version,
    };
};
