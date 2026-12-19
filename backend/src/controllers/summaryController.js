import {
    buatSummaryPeriode,
    ambilRiwayatSummary,
    ambilDetailSummary,
} from '../services/summaryService.js';

/**
 * POST /api/v1/summary
 */
export const handleCreateSummary = async (req, res, next) => {
    try {
        const { statusCode, summary } = await buatSummaryPeriode(req.bodySummary);
        return res.status(statusCode).json({
            success: true,
            data: summary,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * GET /api/v1/summary/history
 */
export const handleListSummaries = async (req, res, next) => {
    try {
        const hasil = await ambilRiwayatSummary(req.querySummaryHistory);
        return res.status(200).json({
            success: true,
            data: hasil.data,
            meta: hasil.meta,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * GET /api/v1/summary/:id
 */
export const handleGetSummary = async (req, res, next) => {
    try {
        const data = await ambilDetailSummary(req.paramSummary.id);
        return res.status(200).json({
            success: true,
            data,
        });
    } catch (err) {
        return next(err);
    }
};
