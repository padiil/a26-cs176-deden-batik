/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Menghapus tabel master `motif` karena daftar motif kini diambil langsung
 * dari nilai unik kolom `orders.motif`.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
    pgm.dropTable('motif', { ifExists: true, cascade: true });
};

/**
 * Mengembalikan tabel `motif` bila migrasi di-rollback.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
    pgm.createTable('motif', {
        id: {
            type: 'SERIAL',
            primaryKey: true,
        },
        name: {
            type: 'VARCHAR(100)',
            notNull: true,
        },
        data_source: {
            type: 'VARCHAR(16)',
            notNull: true,
            default: 'real',
        },
        created_at: {
            type: 'TIMESTAMPTZ',
            notNull: true,
            default: pgm.func('CURRENT_TIMESTAMP'),
        },
    });

    pgm.createIndex('motif', 'LOWER(name)', {
        name: 'idx_motif_lower_name_unique',
        unique: true,
    });
};
