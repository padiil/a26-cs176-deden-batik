import { cekKesehatanLayanan } from '../services/healthService.js';

/**
 * GET /api/v1/health
 */
export const handleGetHealth = async (req, res, next) => {
    try {
        const data = await cekKesehatanLayanan();
        return res.status(200).json({
            success: true,
            data,
        });
    } catch (err) {
        return next(err);
    }
};
