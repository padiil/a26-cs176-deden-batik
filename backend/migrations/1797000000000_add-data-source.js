/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Migrasi: Tambah kolom data_source ('real' | 'dummy', default 'real')
 * pada tabel pesanan dan motif untuk membedakan data asli dan data dummy.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
export const up = (pgm) => {
    pgm.addColumn('pesanan', {
        data_source: {
            type: 'VARCHAR(10)',
            notNull: true,
            default: 'real',
            check: "data_source IN ('real', 'dummy')",
        },
    });

    pgm.createIndex('pesanan', 'data_source', {
        name: 'idx_pesanan_data_source',
    });

    pgm.addColumn('motif', {
        data_source: {
            type: 'VARCHAR(10)',
            notNull: true,
            default: 'real',
            check: "data_source IN ('real', 'dummy')",
        },
    });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
export const down = (pgm) => {
    pgm.dropColumn('motif', 'data_source');
    pgm.dropIndex('pesanan', 'data_source', { name: 'idx_pesanan_data_source' });
    pgm.dropColumn('pesanan', 'data_source');
};
