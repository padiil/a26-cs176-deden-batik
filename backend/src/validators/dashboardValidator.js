import Joi from 'joi';
import { validasiTanggalJoi } from './pesananValidator.js';

export const skemaQueryDashboard = Joi.object({
    from: Joi.string().custom(validasiTanggalJoi).optional(),
    to: Joi.string().custom(validasiTanggalJoi).optional(),
    dataSource: Joi.string().valid('real', 'dummy', 'all').default('all'),
    limit: Joi.number().integer().min(1).max(20).default(10),
}).custom((value, helpers) => {
    if (value.from && value.to && value.from > value.to) {
        return helpers.error('any.custom', {
            message: 'Tanggal awal (from) tidak boleh lebih besar dari tanggal akhir (to).',
        });
    }
    return value;
}).messages({
    'any.only': 'Nilai {{#label}} tidak valid.',
    'number.base': '{{#label}} harus berupa angka.',
    'number.integer': '{{#label}} harus berupa bilangan bulat.',
    'number.min': '{{#label}} minimal {{#limit}}.',
    'number.max': '{{#label}} maksimal {{#limit}}.',
    'any.custom': '{{#message}}',
});
