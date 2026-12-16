/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Migrasi: Tambah kolom note_ref pada pesanan serta tabel dataset_state + trigger
 * untuk melacak perubahan dataset pesanan (deteksi forecast stale).
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
    pgm.addColumn('pesanan', {
        note_ref: {
            type: 'VARCHAR(40)',
            check: "note_ref IS NULL OR btrim(note_ref) <> ''",
        },
    });

    pgm.createIndex('pesanan', 'note_ref', {
        name: 'idx_pesanan_note_ref',
        where: 'note_ref IS NOT NULL',
    });

    pgm.createTable('dataset_state', {
        id: {
            type: 'SMALLINT',
            primaryKey: true,
            default: 1,
            check: 'id = 1',
        },
        version: {
            type: 'BIGINT',
            notNull: true,
            default: 0,
        },
        changed_at: {
            type: 'TIMESTAMPTZ',
            notNull: true,
            default: pgm.func('now()'),
        },
    });

    pgm.sql('INSERT INTO dataset_state (id) VALUES (1);');

    pgm.sql(`
        CREATE FUNCTION bump_dataset_version() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE dataset_state SET version = version + 1, changed_at = now() WHERE id = 1;
            RETURN NULL;
        END;
        $$;
    `);

    pgm.sql(`
        CREATE TRIGGER pesanan_bump_dataset_version
            AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON pesanan
            FOR EACH STATEMENT EXECUTE FUNCTION bump_dataset_version();
    `);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
    pgm.sql('DROP TRIGGER IF EXISTS pesanan_bump_dataset_version ON pesanan;');
    pgm.sql('DROP FUNCTION IF EXISTS bump_dataset_version();');
    pgm.dropTable('dataset_state');
    pgm.dropIndex('pesanan', 'note_ref', { name: 'idx_pesanan_note_ref' });
    pgm.dropColumn('pesanan', 'note_ref');
};
