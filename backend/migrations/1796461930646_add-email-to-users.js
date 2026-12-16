/**
 * Migrasi: Tambah kolom email ke tabel users.
 * Nullable agar akun admin lama tetap valid; UNIQUE untuk memastikan satu email per akun.
 */

export const up = (pgm) => {
    pgm.addColumn('users', {
        email: {
            type: 'varchar(255)',
            unique: true,
        },
    });
};

export const down = (pgm) => {
    pgm.dropColumn('users', 'email');
};
