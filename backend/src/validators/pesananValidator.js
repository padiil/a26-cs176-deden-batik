import Joi from 'joi';

const TANGGAL_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Normalisasi teks: trim, gabungkan spasi ganda menjadi satu, lalu Title Case.
 * Contoh: "  ondel   oren " -> "Ondel Oren"
 */
export const normalisasiTeks = (nilai) => {
    if (typeof nilai !== 'string') return '';
    return nilai
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((kata) => kata.charAt(0).toUpperCase() + kata.slice(1).toLowerCase())
        .join(' ');
};

/**
 * Mengembalikan tanggal hari ini (YYYY-MM-DD) pada zona waktu Asia/Jakarta.
 */
export const hariIniJakarta = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());

export const validasiTanggalKalender = (nilai) => {
    if (typeof nilai !== 'string' || !TANGGAL_REGEX.test(nilai)) {
        return false;
    }
    const [y, m, d] = nilai.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() + 1 === m &&
        dt.getUTCDate() === d
    );
};

export const validasiTanggalJoi = (nilai, helpers) => {
    if (!validasiTanggalKalender(nilai)) {
        return helpers.message('Format tanggal harus YYYY-MM-DD.');
    }
    return nilai;
};

const validasiOrderDateJoi = (nilai, helpers) => {
    if (!validasiTanggalKalender(nilai)) {
        return helpers.message('Format tanggal harus YYYY-MM-DD.');
    }
    if (nilai > hariIniJakarta()) {
        return helpers.message('Tanggal pesanan tidak boleh melewati hari ini.');
    }
    return nilai;
};

const validasiQuantityJoi = (nilai, helpers) => {
    if (nilai === undefined || nilai === null || nilai === '') {
        return helpers.message('Jumlah wajib diisi.');
    }
    if (typeof nilai !== 'number' || !Number.isInteger(nilai) || nilai < 1 || nilai > 100000) {
        return helpers.message('Jumlah harus bilangan bulat lebih dari 0.');
    }
    return nilai;
};

export const skemaOrderInput = Joi.object({
    orderDate: Joi.string()
        .required()
        .custom(validasiOrderDateJoi)
        .messages({
            'any.required': 'Tanggal pesanan wajib diisi.',
            'string.empty': 'Tanggal pesanan wajib diisi.',
            'string.base': 'Format tanggal harus YYYY-MM-DD.',
        }),
    motif: Joi.string()
        .trim()
        .replace(/\s+/g, ' ')
        .min(1)
        .max(60)
        .required()
        .custom((val) => normalisasiTeks(val))
        .messages({
            'any.required': 'Motif wajib diisi.',
            'string.empty': 'Motif wajib diisi.',
            'string.min': 'Motif wajib diisi.',
            'string.max': 'Motif maksimal {#limit} karakter.',
            'string.base': 'Motif wajib diisi.',
        }),
    color: Joi.alternatives()
        .try(
            Joi.string().trim().replace(/\s+/g, ' ').max(60).allow('', null),
            Joi.valid(null)
        )
        .optional()
        .default(null)
        .custom((val) => (val && String(val).trim() !== '' ? String(val).trim() : null))
        .messages({
            'string.max': 'Warna maksimal {#limit} karakter.',
        }),
    quantity: Joi.any()
        .required()
        .custom(validasiQuantityJoi)
        .messages({
            'any.required': 'Jumlah wajib diisi.',
        }),
    customerCity: Joi.string()
        .trim()
        .replace(/\s+/g, ' ')
        .min(1)
        .max(60)
        .required()
        .custom((val) => normalisasiTeks(val))
        .messages({
            'any.required': 'Asal pelanggan wajib diisi.',
            'string.empty': 'Asal pelanggan wajib diisi.',
            'string.min': 'Asal pelanggan wajib diisi.',
            'string.max': 'Asal pelanggan maksimal {#limit} karakter.',
            'string.base': 'Asal pelanggan wajib diisi.',
        }),
    noteRef: Joi.alternatives()
        .try(
            Joi.string().trim().replace(/\s+/g, ' ').max(40).allow('', null),
            Joi.valid(null)
        )
        .optional()
        .default(null)
        .custom((val) => (val && String(val).trim() !== '' ? String(val).trim() : null))
        .messages({
            'string.max': 'Nomor nota maksimal {#limit} karakter.',
        }),
    dataSource: Joi.string()
        .valid('real', 'dummy')
        .optional()
        .default('real')
        .messages({
            'any.only': 'dataSource hanya boleh bernilai real atau dummy.',
        }),
});

export const skemaQueryOrders = Joi.object({
    q: Joi.string().trim().max(100).optional(),
    motif: Joi.string().trim().max(60).custom((val) => normalisasiTeks(val)).optional(),
    customerCity: Joi.string().trim().max(60).custom((val) => normalisasiTeks(val)).optional(),
    from: Joi.string().custom(validasiTanggalJoi).optional(),
    to: Joi.string().custom(validasiTanggalJoi).optional(),
    dataSource: Joi.string().valid('real', 'dummy', 'all').default('all'),
    sort: Joi.string()
        .valid('orderDate', '-orderDate', 'quantity', '-quantity', 'motif', '-motif', 'createdAt', '-createdAt')
        .optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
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

export const skemaImportDataSource = Joi.object({
    dataSource: Joi.string()
        .empty('')
        .valid('real', 'dummy')
        .optional()
        .default('real')
        .messages({
            'any.only': 'dataSource hanya boleh bernilai real atau dummy.',
        }),
});

export const skemaParamIdPesanan = Joi.object({
    id: Joi.string()
        .pattern(UUID_REGEX)
        .lowercase()
        .required()
        .messages({
            'any.required': 'Format ID pesanan harus berupa UUID.',
            'string.base': 'Format ID pesanan harus berupa UUID.',
            'string.empty': 'Format ID pesanan harus berupa UUID.',
            'string.pattern.base': 'Format ID pesanan harus berupa UUID.',
        }),
});
