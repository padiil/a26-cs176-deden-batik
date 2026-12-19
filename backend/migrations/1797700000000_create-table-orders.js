/**
 * Tabel `orders` yang dipakai semua repository (pesanan, dashboard, forecast).
 *
 * Skema sama dengan `db/migrations/001_init.sql` di monorepo. Sebelumnya tabel ini
 * hanya ada di database yang di-setup lewat SQL itu, sehingga database baru yang
 * dimigrasi dengan `npm run migrate up` gagal dengan `relation "orders" does not exist`.
 * Tabel lama `pesanan` dibiarkan (tidak dipakai kode lagi, tidak dihapus).
 *
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
    pgm.sql(`
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'data_source') THEN
                CREATE TYPE data_source AS ENUM ('real', 'dummy');
            END IF;
        END $$;

        CREATE TABLE IF NOT EXISTS orders (
            id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            order_date    date        NOT NULL,
            motif         varchar(60) NOT NULL CHECK (btrim(motif) <> ''),
            color         varchar(60)          CHECK (color IS NULL OR btrim(color) <> ''),
            quantity      integer     NOT NULL CHECK (quantity BETWEEN 1 AND 100000),
            customer_city varchar(60) NOT NULL CHECK (btrim(customer_city) <> ''),
            note_ref      varchar(40)          CHECK (note_ref IS NULL OR btrim(note_ref) <> ''),
            data_source   data_source NOT NULL DEFAULT 'real',
            created_at    timestamptz NOT NULL DEFAULT now(),
            updated_at    timestamptz NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS orders_order_date_idx    ON orders (order_date DESC);
        CREATE INDEX IF NOT EXISTS orders_motif_idx         ON orders (motif);
        CREATE INDEX IF NOT EXISTS orders_customer_city_idx ON orders (customer_city);
        CREATE INDEX IF NOT EXISTS orders_note_ref_idx      ON orders (note_ref) WHERE note_ref IS NOT NULL;
        CREATE INDEX IF NOT EXISTS orders_source_date_idx   ON orders (data_source, order_date);

        CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            NEW.updated_at := now();
            RETURN NEW;
        END;
        $$;

        DROP TRIGGER IF EXISTS orders_set_updated_at ON orders;
        CREATE TRIGGER orders_set_updated_at
            BEFORE UPDATE ON orders
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();

        DROP TRIGGER IF EXISTS orders_bump_dataset_version ON orders;
        CREATE TRIGGER orders_bump_dataset_version
            AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON orders
            FOR EACH STATEMENT EXECUTE FUNCTION bump_dataset_version();
    `);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
    pgm.sql('DROP TABLE IF EXISTS orders;');
    pgm.sql('DROP TYPE IF EXISTS data_source;');
};
