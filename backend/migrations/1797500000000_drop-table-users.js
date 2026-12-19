/**
 * Migrasi: Hapus tabel users yang sudah tidak dipakai.
 * Semua data dan fungsi login telah dipindahkan ke tabel admins
 * sejak migrasi 1797400000000_create-table-admins.js.
 */

export const up = (pgm) => {
    pgm.dropTable('users', { ifExists: true });
};

export const down = (pgm) => {
    pgm.createTable('users', {
        id: {
            type: 'serial',
            primaryKey: true,
        },
        username: {
            type: 'varchar(100)',
            notNull: true,
            unique: true,
        },
        password_hash: {
            type: 'varchar(255)',
            notNull: true,
        },
        email: {
            type: 'varchar(255)',
            unique: true,
        },
        created_at: {
            type: 'date',
            notNull: true,
            default: pgm.func('CURRENT_DATE'),
        },
    });
};
