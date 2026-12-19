import Joi from 'joi';

// ─────────────────────────────────────────────────────────────────────────────
// SKEMA VALIDASI: Login admin
// ─────────────────────────────────────────────────────────────────────────────

export const skemaLogin = Joi.object({
    username: Joi.string()
        .trim()
        .min(1)
        .max(50)
        .required()
        .messages({
            'string.base': 'Username wajib diisi.',
            'string.empty': 'Username wajib diisi.',
            'string.min': 'Username wajib diisi.',
            'string.max': 'Username maksimal {#limit} karakter.',
            'any.required': 'Username wajib diisi.',
        }),

    password: Joi.string()
        .min(1)
        .max(100)
        .required()
        .messages({
            'string.base': 'Password wajib diisi.',
            'string.empty': 'Password wajib diisi.',
            'string.min': 'Password wajib diisi.',
            'string.max': 'Password maksimal {#limit} karakter.',
            'any.required': 'Password wajib diisi.',
        }),
});

/* [DINONAKTIFKAN v0.2.0] Lupa kata sandi diganti menjadi npm run reset-password oleh pengelola
// ─────────────────────────────────────────────────────────────────────────────
// SKEMA VALIDASI: Lupa kata sandi
// ─────────────────────────────────────────────────────────────────────────────

export const skemaLupaSandi = Joi.object({
    email: Joi.string()
        .trim()
        .lowercase()
        .email({ tlds: { allow: false } })
        .max(255)
        .required()
        .messages({
            'string.base': '"email" harus berupa teks.',
            'string.empty': '"email" tidak boleh kosong.',
            'string.email': 'Format "email" tidak valid.',
            'string.max': '"email" maksimal hanya boleh {#limit} karakter.',
            'any.required': '"email" wajib diisi.',
        }),
});

// ─────────────────────────────────────────────────────────────────────────────
// SKEMA VALIDASI: Atur ulang kata sandi
// ─────────────────────────────────────────────────────────────────────────────

export const skemaAturUlangSandi = Joi.object({
    token: Joi.string()
        .trim()
        .min(1)
        .max(255)
        .required()
        .messages({
            'string.base': '"token" harus berupa teks.',
            'string.empty': '"token" tidak boleh kosong.',
            'string.min': '"token" tidak boleh kosong.',
            'string.max': '"token" maksimal hanya boleh {#limit} karakter.',
            'any.required': '"token" wajib diisi.',
        }),

    password: Joi.string()
        .min(8)
        .required()
        .custom((value, helpers) => {
            if (Buffer.byteLength(value, 'utf8') > 72) {
                return helpers.error('string.maxBytes');
            }
            return value;
        })
        .messages({
            'string.base': '"password" harus berupa teks.',
            'string.empty': '"password" tidak boleh kosong.',
            'string.min': '"password" minimal harus memiliki {#limit} karakter.',
            'string.maxBytes': '"password" maksimal 72 byte.',
            'any.required': '"password" wajib diisi.',
        }),

    confirmPassword: Joi.string()
        .valid(Joi.ref('password'))
        .optional()
        .messages({
            'any.only': 'Konfirmasi kata sandi tidak cocok.',
            'string.base': 'Konfirmasi kata sandi harus berupa teks.',
        }),
});
*/

// ─────────────────────────────────────────────────────────────────────────────
// SKEMA VALIDASI: Ubah kata sandi admin (PUT /auth/password)
// ─────────────────────────────────────────────────────────────────────────────

export const skemaUbahSandi = Joi.object({
    currentPassword: Joi.string()
        .min(1)
        .max(100)
        .required()
        .messages({
            'string.base': '"currentPassword" harus berupa teks.',
            'string.empty': '"currentPassword" wajib diisi.',
            'string.min': '"currentPassword" wajib diisi.',
            'string.max': '"currentPassword" maksimal {#limit} karakter.',
            'any.required': '"currentPassword" wajib diisi.',
        }),

    newPassword: Joi.string()
        .min(8)
        .invalid(Joi.ref('currentPassword'))
        .required()
        .custom((value, helpers) => {
            if (Buffer.byteLength(value, 'utf8') > 72) {
                return helpers.error('string.maxBytes');
            }
            return value;
        })
        .messages({
            'string.base': '"newPassword" harus berupa teks.',
            'string.empty': '"newPassword" tidak boleh kosong.',
            'string.min': '"newPassword" minimal harus memiliki {#limit} karakter.',
            'string.maxBytes': '"newPassword" maksimal 72 byte.',
            'any.invalid': 'Kata sandi baru tidak boleh sama dengan kata sandi lama.',
            'any.required': '"newPassword" wajib diisi.',
        }),

    confirmPassword: Joi.string()
        .valid(Joi.ref('newPassword'))
        .optional()
        .messages({
            'any.only': 'Konfirmasi kata sandi tidak cocok.',
            'string.base': 'Konfirmasi kata sandi harus berupa teks.',
        }),
});
