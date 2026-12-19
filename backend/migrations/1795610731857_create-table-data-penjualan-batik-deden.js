/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @param run {() => void | undefined}
 * @returns {Promise<void> | void}
 */
export const up = (pgm) => {
    pgm.createTable('pesanan', {
        id:{
            type:'SERIAL',
            primaryKey:true,
        },
        tanggal: {
            type:'DATE',
            notNull: true,
        },
        motif:{
            type:'VARCHAR(100)',
            notNull: true,
        },
        jumlah: {
            type: 'INTEGER',
            notNull: true,
            check: 'jumlah > 0',
        },
        asal_pelanggan: {
            type: 'VARCHAR(100)',
            notNull: true, // sudah diperbaiki typo notnull nya
        },
        created_at: {
            type: 'DATE',
            notNull: true,
            default: pgm.func('CURRENT_DATE'),
        }
    });

    pgm.createIndex('pesanan', 'tanggal');
};

export const down = (pgm) => {
    pgm.dropTable('pesanan');
};
