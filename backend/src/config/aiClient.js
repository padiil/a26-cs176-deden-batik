/**
 * Error khusus untuk komunikasi ke layanan AI internal (FastAPI).
 */
export class AiServiceError extends Error {
    constructor(code, message, statusCode = 503) {
        super(message);
        this.name = 'AiServiceError';
        this.code = code;
        this.statusCode = statusCode;
    }
}

/**
 * Mengirim request POST JSON ke layanan AI internal dengan header X-API-Key dan timeout.
 *
 * @param {string} path - Path endpoint AI service (mis. '/forecast' atau '/summary').
 * @param {object} body - Payload snake_case sesuai kontrak ai-service.openapi.yaml.
 * @param {number} timeoutMs - Batas waktu tunggu dalam milidetik.
 * @returns {Promise<object>} Respons JSON dari layanan AI.
 */
export const panggilAiService = async (path, body, timeoutMs) => {
    const baseUrl = process.env.AI_SERVICE_URL?.trim();
    if (!baseUrl) {
        throw new AiServiceError(
            'AI_SERVICE_UNAVAILABLE',
            'Layanan prediksi sedang tidak tersedia. Coba lagi beberapa saat.',
            503
        );
    }

    const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.AI_SERVICE_KEY?.trim()) {
        headers['X-API-Key'] = process.env.AI_SERVICE_KEY.trim();
    }

    let response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (err) {
        if (err.name === 'TimeoutError' || err.name === 'AbortError') {
            throw new AiServiceError(
                'AI_SERVICE_TIMEOUT',
                'Layanan AI melebihi batas waktu tunggu.',
                504
            );
        }
        throw new AiServiceError(
            'AI_SERVICE_UNAVAILABLE',
            'Layanan prediksi sedang tidak tersedia. Coba lagi beberapa saat.',
            503
        );
    }

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (!response.ok) {
        const remoteCode = data?.error?.code;
        const remoteMsg = data?.error?.message;
        if (response.status >= 500 || response.status === 401 || !remoteCode) {
            throw new AiServiceError(
                'AI_SERVICE_UNAVAILABLE',
                remoteMsg || 'Layanan prediksi sedang tidak tersedia. Coba lagi beberapa saat.',
                503
            );
        }
        throw new AiServiceError(
            remoteCode,
            remoteMsg || 'Permintaan ke layanan AI tidak valid.',
            response.status
        );
    }

    return data;
};
