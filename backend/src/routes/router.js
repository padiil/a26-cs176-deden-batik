import { Router } from 'express';
import multer from 'multer';
import {
    handleAmbilPesanan,
    handleAmbilPesananById,
    handleTambahPesanan,
    handleUbahPesanan,
    handleHapusPesanan,
    handleAmbilOpsiPesanan,
    handleImporPesanan,
    handleUnduhTemplateImpor,
} from '../controllers/pesananController.js';
import {
    handleLogin,
    handleLogout,
    handleGetMe,
    handleUbahSandi,
} from '../controllers/authController.js';
import { handleGetDashboard } from '../controllers/dashboardController.js';
import { handleGetForecast, handleRefreshForecast } from '../controllers/forecastController.js';
import {
    handleCreateSummary,
    handleListSummaries,
    handleGetSummary,
} from '../controllers/summaryController.js';
import { handleGetHealth } from '../controllers/healthController.js';

import { verifikasiTokenKontrak } from '../middlewares/auth.js';
import { errorHandlerKontrak } from '../middlewares/errorHandler.js';
import { validate } from '../middlewares/validate.js';
import { validasiTipeFile } from '../middlewares/uploadFile.js';
import { batasLoginGagal } from '../middlewares/rateLimitLogin.js';

import { skemaLogin, skemaUbahSandi } from '../validators/authValidator.js';
import {
    skemaOrderInput,
    skemaQueryOrders,
    skemaParamIdPesanan,
} from '../validators/pesananValidator.js';
import { skemaQueryDashboard } from '../validators/dashboardValidator.js';
import { skemaQueryForecast } from '../validators/forecastValidator.js';
import {
    skemaBodySummary,
    skemaQuerySummaryHistory,
    skemaParamUuid,
} from '../validators/summaryValidator.js';

const router = Router();

// Konfigurasi multer: simpan file di memori (buffer), batas maksimal 2 MB
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
});

const validasiIdPesanan = validate(
    skemaParamIdPesanan,
    'params',
    'idPesanan',
    'ID pesanan tidak valid.',
    (v) => v.id
);

// ─── Rute Health Check (Tanpa Autentikasi) ────────────────────────────────────
router.get('/health', handleGetHealth);

// ─── Rute Autentikasi ─────────────────────────────────────────────────────────
router.post(
    '/auth/login',
    validate(skemaLogin, 'body', 'dataLogin', 'Data login tidak valid. Periksa kolom yang bermasalah.'),
    batasLoginGagal,
    handleLogin
);

// ─── Rute Terproteksi (JWT Bearer) ────────────────────────────────────────────
const protectedRouter = Router();
protectedRouter.use(verifikasiTokenKontrak);

protectedRouter.post('/auth/logout', handleLogout);
protectedRouter.get('/auth/me', handleGetMe);
protectedRouter.put(
    '/auth/password',
    validate(skemaUbahSandi, 'body', 'dataUbahSandi', 'Data kata sandi tidak valid.'),
    handleUbahSandi
);

// Orders: rute statis harus sebelum /orders/:id
protectedRouter.get('/orders/options', handleAmbilOpsiPesanan);
protectedRouter.get('/orders/import/template', handleUnduhTemplateImpor);
protectedRouter.post('/orders/import', upload.single('file'), validasiTipeFile, handleImporPesanan);

protectedRouter.get(
    '/orders',
    validate(skemaQueryOrders, 'query', 'queryPesanan', 'Parameter pencarian pesanan tidak valid.'),
    handleAmbilPesanan
);
protectedRouter.post(
    '/orders',
    validate(skemaOrderInput, 'body', 'dataPesanan', 'Data pesanan belum valid. Periksa kolom yang ditandai.'),
    handleTambahPesanan
);
protectedRouter.get('/orders/:id', validasiIdPesanan, handleAmbilPesananById);
protectedRouter.put(
    '/orders/:id',
    validasiIdPesanan,
    validate(skemaOrderInput, 'body', 'dataPesanan', 'Data pesanan belum valid. Periksa kolom yang ditandai.'),
    handleUbahPesanan
);
protectedRouter.delete('/orders/:id', validasiIdPesanan, handleHapusPesanan);

// Dashboard, Forecast, Summary
protectedRouter.get(
    '/dashboard',
    validate(skemaQueryDashboard, 'query', 'queryDashboard', 'Parameter dashboard tidak valid.'),
    handleGetDashboard
);

protectedRouter.get(
    '/forecast',
    validate(skemaQueryForecast, 'query', 'queryForecast', 'Parameter tidak valid.'),
    handleGetForecast
);

protectedRouter.post('/forecast/refresh', handleRefreshForecast);

protectedRouter.post(
    '/summary',
    validate(skemaBodySummary, 'body', 'bodySummary', 'Parameter ringkasan tidak valid.'),
    handleCreateSummary
);

protectedRouter.get(
    '/summary/history',
    validate(skemaQuerySummaryHistory, 'query', 'querySummaryHistory', 'Parameter paginasi tidak valid.'),
    handleListSummaries
);

protectedRouter.get(
    '/summary/:id',
    validate(skemaParamUuid, 'params', 'paramSummary', 'ID ringkasan tidak valid.'),
    handleGetSummary
);

protectedRouter.use(errorHandlerKontrak);
router.use(protectedRouter);

export default router;
