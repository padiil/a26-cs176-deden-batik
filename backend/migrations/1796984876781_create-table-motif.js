/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Migrasi: buat tabel motif dan ganti kolom teks pesanan.motif menjadi FK motif_id.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
export const up = (pgm) => {
    // 1. Buat tabel motif dan unique index pada LOWER(name)
    pgm.createTable('motif', {
        id: {
            type: 'SERIAL',
            primaryKey: true,
        },
        name: {
            type: 'VARCHAR(100)',
            notNull: true,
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

    // 2. Isi tabel motif dari pesanan.motif (DISTINCT, dirapikan: TRIM, spasi ganda jadi satu, huruf kecil)
    pgm.sql(`
        INSERT INTO motif (name)
        SELECT DISTINCT LOWER(REGEXP_REPLACE(TRIM(motif), '\\s+', ' ', 'g'))
        FROM pesanan
        WHERE motif IS NOT NULL AND TRIM(motif) <> ''
        ON CONFLICT DO NOTHING;
    `);

    // 3. Tambah pesanan.motif_id sebagai FK ke motif(id) dengan ON DELETE RESTRICT, lalu indeks
    pgm.addColumn('pesanan', {
        motif_id: {
            type: 'INTEGER',
            references: '"motif"(id)',
            onDelete: 'RESTRICT',
        },
    });

    pgm.createIndex('pesanan', 'motif_id', {
        name: 'idx_pesanan_motif_id',
    });

    // 4. Isi motif_id dari pencocokan nama dengan normalisasi yang sama
    pgm.sql(`
        UPDATE pesanan p
        SET motif_id = m.id
        FROM motif m
        WHERE LOWER(REGEXP_REPLACE(TRIM(p.motif), '\\s+', ' ', 'g')) = LOWER(m.name);
    `);

    // 5. Pengaman sebelum menghapus kolom motif: pastikan tidak ada motif_id NULL
    pgm.sql(`
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pesanan WHERE motif_id IS NULL) THEN
                RAISE EXCEPTION 'Migrasi dibatalkan: masih ada baris pesanan dengan motif_id NULL.';
            END IF;
        END $$;
    `);

    // 6. Jadikan motif_id NOT NULL, lalu hapus kolom teks motif secara permanen
    pgm.alterColumn('pesanan', 'motif_id', {
        notNull: true,
    });

    pgm.dropColumn('pesanan', 'motif');
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 * @returns {Promise<void> | void}
 */
export const down = (pgm) => {
    // 1. Tambah kembali kolom teks motif (nullable sementara)
    pgm.addColumn('pesanan', {
        motif: {
            type: 'VARCHAR(100)',
        },
    });

    // 2. Isi kembali pesanan.motif dari hasil JOIN ke tabel motif
    pgm.sql(`
        UPDATE pesanan p
        SET motif = m.name
        FROM motif m
        WHERE p.motif_id = m.id;
    `);

    // 3. Jadikan kolom motif NOT NULL
    pgm.alterColumn('pesanan', 'motif', {
        notNull: true,
    });

    // 4. Hapus index dan kolom motif_id
    pgm.dropIndex('pesanan', 'motif_id', {
        name: 'idx_pesanan_motif_id',
        ifExists: true,
    });

    pgm.dropColumn('pesanan', 'motif_id');

    // 5. Hapus tabel motif
    pgm.dropTable('motif');
};
