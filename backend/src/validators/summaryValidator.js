import Joi from 'joi';
import { validasiTanggalJoi } from './pesananValidator.js';

export const skemaBodySummary = Joi.object({
    from: Joi.string().custom(validasiTanggalJoi).required().messages({
        'any.required': 'Tanggal awal (from) wajib diisi.',
    }),
    to: Joi.string().custom(validasiTanggalJoi).required().messages({
        'any.required': 'Tanggal akhir (to) wajib diisi.',
    }),
    dataSource: Joi.string().valid('real', 'dummy', 'all').default('all'),
}).custom((value, helpers) => {
    if (value.from > value.to) {
        return helpers.message('Tanggal awal (from) tidak boleh lebih besar dari tanggal akhir (to).');
    }
    return value;
});

export const skemaQuerySummaryHistory = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
});

export const skemaParamUuid = Joi.object({
    id: Joi.string().uuid().required().messages({
        'string.guid': 'Format ID ringkasan tidak valid.',
    }),
});
