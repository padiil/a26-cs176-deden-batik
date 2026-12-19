const port = process.env.PORT || '3000';

const errorEnvelopeRef = { $ref: '#/components/schemas/ErrorEnvelope' };

const swaggerDocument = {
    openapi: '3.1.0',
    info: {
        title: 'Deden Batik Admin API',
        version: '0.2.0',
        summary: 'Public REST API (Express) consumed by the admin web app.',
        description:
            'Contract between the front-end (React) and back-end (Express) for capstone team A26-CS176. All endpoints except POST /auth/login and GET /health require Authorization: Bearer <token>.',
    },
    servers: [
        {
            url: `http://localhost:${port}/api/v1`,
            description: 'Local',
        },
    ],
    security: [{ bearerAuth: [] }],
    tags: [
        { name: 'Auth' },
        { name: 'Orders' },
        { name: 'Import' },
        { name: 'Dashboard' },
        { name: 'Forecast' },
        { name: 'Summary' },
        { name: 'Health' },
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
            },
        },
        schemas: {
            ErrorEnvelope: {
                type: 'object',
                required: ['success', 'error'],
                properties: {
                    success: { type: 'boolean', example: false },
                    error: {
                        type: 'object',
                        required: ['code', 'message'],
                        properties: {
                            code: { type: 'string' },
                            message: { type: 'string' },
                            details: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                    properties: {
                                        field: { type: 'string' },
                                        message: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            OrderInput: {
                type: 'object',
                required: ['orderDate', 'motif', 'quantity', 'customerCity'],
                properties: {
                    orderDate: { type: 'string', format: 'date', example: '2026-06-08' },
                    motif: { type: 'string', minLength: 1, maxLength: 60, example: 'Ondel' },
                    color: { type: 'string', nullable: true, maxLength: 60, example: 'Oren Gold' },
                    quantity: { type: 'integer', minimum: 1, maximum: 100000, example: 100 },
                    customerCity: { type: 'string', minLength: 1, maxLength: 60, example: 'Jakarta' },
                    noteRef: { type: 'string', nullable: true, maxLength: 40, example: 'N-20260608-01' },
                    dataSource: { type: 'string', enum: ['real', 'dummy'], default: 'real' },
                },
            },
            Order: {
                allOf: [
                    { $ref: '#/components/schemas/OrderInput' },
                    {
                        type: 'object',
                        properties: {
                            id: { type: 'string', format: 'uuid' },
                            createdAt: { type: 'string', format: 'date-time' },
                            updatedAt: { type: 'string', format: 'date-time' },
                        },
                    },
                ],
            },
        },
    },
    paths: {
        '/health': {
            get: {
                tags: ['Health'],
                summary: 'Service health check',
                security: [],
                responses: {
                    200: { description: 'Health status' },
                },
            },
        },
        '/auth/login': {
            post: {
                tags: ['Auth'],
                summary: 'Log in as admin',
                security: [],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['username', 'password'],
                                properties: {
                                    username: { type: 'string', example: 'admin' },
                                    password: { type: 'string', format: 'password', example: 'rahasia' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Logged in' },
                    400: { description: 'Validation error', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    401: { description: 'Invalid credentials', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    429: { description: 'Too many requests', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/auth/me': {
            get: {
                tags: ['Auth'],
                summary: 'Current admin (token check on page reload)',
                responses: {
                    200: { description: 'Token valid' },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/auth/logout': {
            post: {
                tags: ['Auth'],
                summary: 'Log out current admin and revoke access token',
                responses: {
                    200: { description: 'Logged out' },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/auth/password': {
            put: {
                tags: ['Auth'],
                summary: 'Change current admin password',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['currentPassword', 'newPassword'],
                                properties: {
                                    currentPassword: { type: 'string', format: 'password', example: 'SandiLama123!' },
                                    newPassword: { type: 'string', format: 'password', minLength: 8, example: 'SandiBaru123!' },
                                    confirmPassword: { type: 'string', format: 'password', minLength: 8, example: 'SandiBaru123!' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Password updated and new access token issued' },
                    400: { description: 'Validation error or incorrect current password', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        /* [DINONAKTIFKAN v0.2.0] Lupa kata sandi diganti menjadi npm run reset-password oleh pengelola
        '/auth/lupa-sandi': {
            post: {
                tags: ['Auth'],
                summary: 'Request password reset link via email',
                security: [],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['email'],
                                properties: {
                                    email: { type: 'string', format: 'email', example: 'admin@batikdeden.com' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Request processed (identical response whether email exists or not)' },
                    400: { description: 'Validation error', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    429: { description: 'Too many requests', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/auth/atur-ulang-sandi': {
            post: {
                tags: ['Auth'],
                summary: 'Reset password using one-time token',
                security: [],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['token', 'password'],
                                properties: {
                                    token: { type: 'string', example: 'a1b2c3d4...' },
                                    password: { type: 'string', format: 'password', minLength: 8, example: 'SandiBaru123!' },
                                    confirmPassword: { type: 'string', format: 'password', minLength: 8, example: 'SandiBaru123!' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Password updated' },
                    400: { description: 'Invalid/expired token or validation error', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        */
        '/orders': {
            get: {
                tags: ['Orders'],
                summary: 'List, search and filter orders',
                parameters: [
                    { name: 'q', in: 'query', schema: { type: 'string', maxLength: 100 } },
                    { name: 'motif', in: 'query', schema: { type: 'string' } },
                    { name: 'customerCity', in: 'query', schema: { type: 'string' } },
                    { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'dataSource', in: 'query', schema: { type: 'string', enum: ['real', 'dummy', 'all'], default: 'all' } },
                    {
                        name: 'sort',
                        in: 'query',
                        schema: {
                            type: 'string',
                            enum: ['orderDate', '-orderDate', 'quantity', '-quantity', 'motif', '-motif', 'createdAt', '-createdAt'],
                            default: '-orderDate',
                        },
                    },
                    { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
                    { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
                ],
                responses: {
                    200: { description: 'Page of orders' },
                    400: { description: 'Validation error', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
            post: {
                tags: ['Orders'],
                summary: 'Create an order line',
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderInput' } } },
                },
                responses: {
                    201: { description: 'Order created' },
                    400: { description: 'Validation error', content: { 'application/json': { schema: errorEnvelopeRef } } },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/orders/options': {
            get: {
                tags: ['Orders'],
                summary: 'Distinct values for filter dropdowns and form autocomplete',
                responses: {
                    200: { description: 'Options' },
                    401: { description: 'Unauthorized', content: { 'application/json': { schema: errorEnvelopeRef } } },
                },
            },
        },
        '/orders/import': {
            post: {
                tags: ['Import'],
                summary: 'Import orders from CSV or XLSX (max 2 MB, max 5000 rows)',
                requestBody: {
                    required: true,
                    content: {
                        'multipart/form-data': {
                            schema: {
                                type: 'object',
                                required: ['file'],
                                properties: {
                                    file: { type: 'string', format: 'binary' },
                                    dataSource: { type: 'string', enum: ['real', 'dummy'], default: 'real' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'File processed' },
                    400: { description: 'Empty file, missing columns, or too many rows (> 5000)' },
                    401: { description: 'Unauthorized' },
                    413: { description: 'File larger than 2 MB' },
                    415: { description: 'Unsupported file type' },
                },
            },
        },
        '/orders/import/template': {
            get: {
                tags: ['Import'],
                summary: 'Download the CSV import template',
                responses: {
                    200: { description: 'CSV file' },
                    401: { description: 'Unauthorized' },
                },
            },
        },
        '/orders/{id}': {
            parameters: [
                { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            ],
            get: {
                tags: ['Orders'],
                summary: 'Get one order',
                responses: {
                    200: { description: 'Order' },
                    401: { description: 'Unauthorized' },
                    404: { description: 'Order not found' },
                },
            },
            put: {
                tags: ['Orders'],
                summary: 'Replace an order',
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: { $ref: '#/components/schemas/OrderInput' } } },
                },
                responses: {
                    200: { description: 'Order updated' },
                    400: { description: 'Validation error' },
                    401: { description: 'Unauthorized' },
                    404: { description: 'Order not found' },
                },
            },
            delete: {
                tags: ['Orders'],
                summary: 'Delete an order',
                responses: {
                    200: { description: 'Order deleted' },
                    401: { description: 'Unauthorized' },
                    404: { description: 'Order not found' },
                },
            },
        },
        '/dashboard': {
            get: {
                tags: ['Dashboard'],
                summary: 'All demand-pattern numbers for the dashboard in one call',
                parameters: [
                    { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'dataSource', in: 'query', schema: { type: 'string', enum: ['real', 'dummy', 'all'], default: 'all' } },
                    { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20, default: 10 } },
                ],
                responses: { 200: { description: 'Dashboard data' } },
            },
        },
        '/forecast': {
            get: {
                tags: ['Forecast'],
                summary: 'Latest stored forecast per series',
                parameters: [
                    { name: 'seriesId', in: 'query', schema: { type: 'string' } },
                    { name: 'granularity', in: 'query', schema: { type: 'string', enum: ['month', 'week'], default: 'month' } },
                    { name: 'horizon', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 4, default: 3 } },
                    { name: 'historyMonths', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 36, default: 12 } },
                ],
                responses: { 200: { description: 'Forecast result' } },
            },
        },
        '/forecast/refresh': {
            post: {
                tags: ['Forecast'],
                summary: 'Recompute forecasts in the background',
                responses: { 202: { description: 'Accepted' } },
            },
        },
        '/summary': {
            post: {
                tags: ['Summary'],
                summary: 'Generate an insight summary for a period',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['from', 'to'],
                                properties: {
                                    from: { type: 'string', format: 'date', example: '2026-06-01' },
                                    to: { type: 'string', format: 'date', example: '2026-06-30' },
                                    dataSource: { type: 'string', enum: ['real', 'dummy', 'all'], default: 'all' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Period has no data (NO_DATA template)' },
                    201: { description: 'Summary generated and stored' },
                },
            },
        },
        '/summary/history': {
            get: {
                tags: ['Summary'],
                summary: 'Stored summaries, newest first',
                parameters: [
                    { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
                    { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
                ],
                responses: { 200: { description: 'Page of summaries' } },
            },
        },
        '/summary/{id}': {
            get: {
                tags: ['Summary'],
                summary: 'One stored summary',
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
                ],
                responses: { 200: { description: 'Summary' }, 404: { description: 'Not found' } },
            },
        },
    },
};

export default swaggerDocument;
