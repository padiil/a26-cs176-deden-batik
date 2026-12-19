import Joi from 'joi';

const SERIES_ID_REGEX = /^[a-z0-9-]+$/;

export const skemaQueryForecast = Joi.object({
    seriesId: Joi.string().pattern(SERIES_ID_REGEX).max(60).optional().messages({
        'string.pattern.base': 'Format seriesId tidak valid.',
    }),
    granularity: Joi.string().valid('month', 'week').default('month'),
    horizon: Joi.number().integer().min(1).default(3),
    historyMonths: Joi.number().integer().min(1).max(36).default(12).messages({
        'number.min': 'historyMonths minimal 1.',
        'number.max': 'historyMonths maksimal 36.',
    }),
}).custom((value, helpers) => {
    const maxHorizon = value.granularity === 'week' ? 4 : 3;
    if (value.horizon > maxHorizon) {
        return helpers.message(
            value.granularity === 'week'
                ? 'Horizon prediksi mingguan maksimal 4 minggu.'
                : 'Horizon prediksi maksimal 3 bulan.'
        );
    }
    return value;
});
