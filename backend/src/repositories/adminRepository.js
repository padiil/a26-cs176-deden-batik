import pool from '../config/db.js';

export const cariUserBerdasarkanEmail = async (email) => {
    const result = await pool.query({
        text: 'SELECT id, username, email FROM admins WHERE LOWER(email) = LOWER($1) LIMIT 1',
        values: [email],
    });
    return result.rows[0] ?? null;
};

export const simpanTokenReset = async ({ userId, tokenHash, expiresAt }, db = pool) => {
    const result = await db.query({
        text: `INSERT INTO reset_sandi (user_id, token_hash, expires_at)
               VALUES ($1, $2, $3)
               RETURNING id`,
        values: [userId, tokenHash, expiresAt],
    });
    return result.rows[0];
};

export const hanguskanTokenAktifUser = async (userId, db = pool) => {
    await db.query({
        text: `UPDATE reset_sandi
               SET used_at = NOW()
               WHERE user_id = $1 AND used_at IS NULL`,
        values: [userId],
    });
};

export const cariTokenValidBerdasarkanHash = async (tokenHash, db = pool) => {
    const result = await db.query({
        text: `SELECT id, user_id, expires_at
               FROM reset_sandi
               WHERE token_hash = $1
                 AND used_at IS NULL
                 AND expires_at > NOW()
               LIMIT 1`,
        values: [tokenHash],
    });
    return result.rows[0] ?? null;
};

export const tandaiTokenTerpakai = async (resetId, db = pool) => {
    const result = await db.query({
        text: `UPDATE reset_sandi
               SET used_at = NOW()
               WHERE id = $1 AND used_at IS NULL
               RETURNING id`,
        values: [resetId],
    });
    return result.rowCount > 0;
};

export const ubahPasswordUser = async (userId, passwordHash, db = pool) => {
    await db.query({
        text: `UPDATE admins
               SET password_hash = $1,
                   must_change_password = false,
                   password_changed_at = NOW()
               WHERE id = $2`,
        values: [passwordHash, userId],
    });
};

export const hapusTokenKedaluwarsa = async () => {
    await pool.query('DELETE FROM reset_sandi WHERE expires_at < NOW() OR used_at IS NOT NULL');
};
