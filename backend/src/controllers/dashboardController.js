import { ambilDataDashboard } from '../services/dashboardService.js';

/**
 * GET /api/v1/dashboard
 */
export const handleGetDashboard = async (req, res, next) => {
    try {
        const hasil = await ambilDataDashboard(req.queryDashboard);
        return res.status(200).json({
            success: true,
            data: hasil.data,
            meta: hasil.meta,
        });
    } catch (err) {
        return next(err);
    }
};
