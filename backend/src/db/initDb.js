const fs = require('fs');
const path = require('path');
const db = require('../config/db');

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

async function initDb(executor = db) {
    const sql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    await executor.query(sql);
    return { schemaPath: SCHEMA_PATH };
}

if (require.main === module) {
    initDb()
        .then(async () => {
            console.log('SakhiSetu unified PostgreSQL schema initialized successfully.');
            await db.pool.end();
            process.exit(0);
        })
        .catch(async (err) => {
            console.error('[initDb Error]', err.message);
            try {
                await db.pool.end();
            } catch {
                // Ignore pool shutdown error
            }
            process.exit(1);
        });
}

module.exports = {
    SCHEMA_PATH,
    initDb,
};
