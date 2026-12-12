const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

function isLocalDatabaseUrl(databaseUrl) {
    if (!databaseUrl) return true;
    const raw = String(databaseUrl).trim();
    try {
        const parsed = new URL(raw);
        const host = (parsed.hostname || '').toLowerCase();
        return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
        return /@(localhost|127\.0\.0\.1|\[?::1\]?)(:\d+)?(\/|$)/i.test(raw);
    }
}

function buildPoolConfig(databaseUrl = process.env.DATABASE_URL) {
    const config = {
        connectionString: databaseUrl,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
    };

    if (databaseUrl && !isLocalDatabaseUrl(databaseUrl)) {
        config.ssl = { rejectUnauthorized: false };
    }

    return config;
}

const pool = new Pool(buildPoolConfig());

pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
});

/**
 * Execute a callback inside a strict ACID PostgreSQL transaction.
 * Automatically handles BEGIN, COMMIT, ROLLBACK, and client release.
 */
async function withTransaction(callback) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        try {
            await client.query('ROLLBACK');
        } catch (rollbackErr) {
            console.error('[Transaction Rollback Error]', rollbackErr.message);
        }
        throw err;
    } finally {
        client.release();
    }
}

module.exports = {
    pool,
    query: (text, params) => pool.query(text, params),
    withTransaction,
    isLocalDatabaseUrl,
    buildPoolConfig,
};
