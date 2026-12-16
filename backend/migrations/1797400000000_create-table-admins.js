/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Migrasi: Buat tabel admins sesuai 002_admins.sql (API contract v0.2.0)
 * dengan tambahan kolom email opsional agar fitur lupa kata sandi tetap berjalan.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
    pgm.sql(`
        CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            NEW.updated_at = now();
            RETURN NEW;
        END;
        $$;
    `);

    pgm.createTable('admins', {
        id: {
            type: 'uuid',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        username: {
            type: 'varchar(40)',
            notNull: true,
            unique: true,
            check: "btrim(username) <> ''",
        },
        display_name: {
            type: 'varchar(60)',
            notNull: true,
            default: 'Admin Deden Batik',
        },
        email: {
            type: 'varchar(255)',
            unique: true,
        },
        password_hash: {
            type: 'text',
            notNull: true,
        },
        must_change_password: {
            type: 'boolean',
            notNull: true,
            default: true,
        },
        password_changed_at: {
            type: 'timestamptz',
            notNull: true,
            default: pgm.func('now()'),
        },
        created_at: {
            type: 'timestamptz',
            notNull: true,
            default: pgm.func('now()'),
        },
        updated_at: {
            type: 'timestamptz',
            notNull: true,
            default: pgm.func('now()'),
        },
    });

    pgm.sql(`
        CREATE TRIGGER admins_set_updated_at
            BEFORE UPDATE ON admins
            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);

    pgm.sql(`
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_readonly') THEN
                REVOKE ALL ON admins FROM ds_readonly;
            END IF;
        END $$;
    `);

    // Migrasikan akun yang ada di tabel users (jika ada) dan perbarui FK reset_sandi ke admins(id)
    pgm.sql(`
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'users'
            ) THEN
                INSERT INTO admins (username, email, password_hash, must_change_password)
                SELECT
                    LEFT(btrim(username), 40),
                    email,
                    password_hash,
                    false
                FROM users
                WHERE btrim(username) <> ''
                ON CONFLICT (username) DO NOTHING;
            END IF;
        END $$;
    `);

    pgm.sql(`
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'reset_sandi'
            ) THEN
                TRUNCATE TABLE reset_sandi;
                ALTER TABLE reset_sandi DROP CONSTRAINT IF EXISTS reset_sandi_user_id_fkey;
                ALTER TABLE reset_sandi DROP COLUMN IF EXISTS user_id;
                ALTER TABLE reset_sandi ADD COLUMN user_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE;
                CREATE INDEX IF NOT EXISTS reset_sandi_user_id_idx ON reset_sandi (user_id);
            END IF;
        END $$;
    `);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
    pgm.sql(`
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'reset_sandi'
            ) THEN
                TRUNCATE TABLE reset_sandi;
                ALTER TABLE reset_sandi DROP CONSTRAINT IF EXISTS reset_sandi_user_id_fkey;
                ALTER TABLE reset_sandi DROP COLUMN IF EXISTS user_id;
                IF EXISTS (
                    SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'users'
                ) THEN
                    ALTER TABLE reset_sandi ADD COLUMN user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE;
                END IF;
            END IF;
        END $$;
    `);

    pgm.sql('DROP TRIGGER IF EXISTS admins_set_updated_at ON admins;');
    pgm.dropTable('admins');
};
