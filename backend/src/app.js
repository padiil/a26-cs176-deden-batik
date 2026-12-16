import express from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import router from './routes/router.js';
import swaggerDocument from './config/swagger.js';
import { notFoundHandler, globalErrorHandler } from './middlewares/errorHandler.js';

const app = express();
app.set('trust proxy', 1);

app.use(express.json());

// Dokumentasi interaktif API (Swagger UI) di /api-docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use(cors({
    origin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
}));

// Pasang semua rute di bawah prefix /api/v1
app.use('/api/v1', router);

// Handler route tidak dikenal (404) & error handler global
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
