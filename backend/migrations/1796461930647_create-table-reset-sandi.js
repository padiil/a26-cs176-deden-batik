/**
 * Migrasi: Buat tabel reset_sandi untuk menyimpan hash token atur ulang kata sandi.
 * Token asli tidak pernah disimpan; hanya hash SHA-256 yang disimpan di token_hash.
 */

export const up = (pgm) => {
    pgm.createTable('reset_sandi', {
        id: {
            type: 'serial',
            primaryKey: true,
        },
        user_id: {
            type: 'integer',
            notNull: true,
            references: '"users"',
            onDelete: 'CASCADE',
        },
        token_hash: {
            type: 'varchar(64)',
            notNull: true,
        },
        expires_at: {
            type: 'timestamptz',
            notNull: true,
        },
        used_at: {
            type: 'timestamptz',
        },
        created_at: {
            type: 'timestamptz',
            notNull: true,
            default: pgm.func('NOW()'),
        },
    });

    pgm.createIndex('reset_sandi', 'token_hash');
    pgm.createIndex('reset_sandi', 'user_id');
};

export const down = (pgm) => {
    pgm.dropTable('reset_sandi');
};
