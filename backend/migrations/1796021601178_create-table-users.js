/**
 * Migrasi: Buat tabel users untuk akun admin.
 * Username digunakan sebagai identitas login (unik, tidak boleh duplikat).
 * Password disimpan dalam bentuk hash (bcrypt), bukan plaintext.
 */

export const up = (pgm) => {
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
        created_at: {
            type: 'date',
            notNull: true,
            default: pgm.func('CURRENT_DATE'),
        },
    });
};

export const down = (pgm) => {
    pgm.dropTable('users');
};
