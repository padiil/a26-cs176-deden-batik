import {
    ambilPesanan,
    ambilPesananById,
    simpanPesanan,
    perbaruiPesanan,
    hapusPesananById,
    ambilOpsiPesanan,
    imporPesananDariFile,
    ambilTemplateImporCsv,
} from '../services/pesananService.js';
import { skemaImportDataSource } from '../validators/pesananValidator.js';
import { kirimErrorKontrak } from '../middlewares/errorHandler.js';

/**
 * GET /api/v1/orders
 */
export const handleAmbilPesanan = async (req, res, next) => {
    try {
        const { data, meta } = await ambilPesanan(req.queryPesanan);
        return res.status(200).json({
            success: true,
            data,
            meta,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * GET /api/v1/orders/:id
 */
export const handleAmbilPesananById = async (req, res, next) => {
    try {
        const order = await ambilPesananById(req.idPesanan);
        return res.status(200).json({
            success: true,
            data: order,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * POST /api/v1/orders
 */
export const handleTambahPesanan = async (req, res, next) => {
    try {
        const order = await simpanPesanan(req.dataPesanan);
        return res.status(201).json({
            success: true,
            data: order,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * PUT /api/v1/orders/:id
 */
export const handleUbahPesanan = async (req, res, next) => {
    try {
        const order = await perbaruiPesanan(req.idPesanan, req.dataPesanan);
        return res.status(200).json({
            success: true,
            data: order,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * DELETE /api/v1/orders/:id
 */
export const handleHapusPesanan = async (req, res, next) => {
    try {
        const deleted = await hapusPesananById(req.idPesanan);
        return res.status(200).json({
            success: true,
            data: deleted,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * GET /api/v1/orders/options
 */
export const handleAmbilOpsiPesanan = async (_req, res, next) => {
    try {
        const options = await ambilOpsiPesanan();
        return res.status(200).json({
            success: true,
            data: options,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * POST /api/v1/orders/import
 */
export const handleImporPesanan = async (req, res, next) => {
    try {
        const rawBody = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const { error, value } = skemaImportDataSource.validate(rawBody, {
            abortEarly: false,
            stripUnknown: true,
        });
        if (error) {
            return kirimErrorKontrak(
                res,
                400,
                'VALIDATION_ERROR',
                error.details[0]?.message || 'Data impor belum valid. Periksa kolom yang ditandai.',
                error.details.map((d) => ({
                    field: d.path.join('.') || 'dataSource',
                    message: d.message,
                }))
            );
        }

        const hasil = await imporPesananDariFile(
            req.file.buffer,
            req.file.originalname,
            value.dataSource
        );
        return res.status(200).json({
            success: true,
            data: hasil,
        });
    } catch (err) {
        return next(err);
    }
};

/**
 * GET /api/v1/orders/import/template
 */
export const handleUnduhTemplateImpor = (_req, res) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="template-impor-pesanan.csv"');
    return res.status(200).send(ambilTemplateImporCsv());
};
