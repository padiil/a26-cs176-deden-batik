import {
    ambilForecastTersimpan,
    mulaiRefreshDuaRun,
} from '../services/forecastService.js';

/**
 * GET /api/v1/forecast
 */
export const handleGetForecast = async (req, res, next) => {
    try {
        const data = await ambilForecastTersimpan(req.queryForecast);
        return res.status(200).json({
            success: true,
            data,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * POST /api/v1/forecast/refresh
 */
export const handleRefreshForecast = async (req, res, next) => {
    try {
        const data = await mulaiRefreshDuaRun();
        return res.status(202).json({
            success: true,
            data,
        });
    } catch (err) {
        return next(err);
    }
};
