import { kirimErrorKontrak } from './errorHandler.js';

/**
 * Factory middleware validasi Joi umum untuk req.query, req.body, atau req.params.
 * @param {import('joi').Schema} schema - Skema Joi untuk validasi
 * @param {'query'|'body'|'params'} sumber - Sumber data pada request
 * @param {string} targetKey - Properti req untuk menyimpan hasil validasi
 * @param {string} pesanUmum - Pesan error umum jika validasi gagal
 * @param {(value: any) => any} [transform] - Fungsi transformasi opsional sebelum disimpan ke req[targetKey]
 */
export const validate = (
    schema,
    sumber = 'query',
    targetKey = 'validatedInput',
    pesanUmum = 'Parameter tidak valid.',
    transform = undefined
) => (req, res, next) => {
    let raw;
    if (sumber === 'body') {
        raw = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    } else if (sumber === 'params') {
        raw = req.params;
    } else {
        raw = {};
        for (const [kunci, nilai] of Object.entries(req.query)) {
            if (nilai !== '') {
                raw[kunci] = nilai;
            }
        }
    }

    const { error, value } = schema.validate(raw, {
        abortEarly: false,
        convert: true,
        stripUnknown: true,
    });

    if (error) {
        const details = error.details.map((d) => ({
            field: d.path.length > 0 ? d.path.join('.') : (d.context?.key ?? 'unknown'),
            message: d.message,
        }));
        return kirimErrorKontrak(res, 400, 'VALIDATION_ERROR', pesanUmum, details);
    }

    req[targetKey] = transform ? transform(value) : value;
    return next();
};
