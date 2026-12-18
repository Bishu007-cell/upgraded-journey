import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { config } from '../src/config/env.js';

const { Client } = pg;
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const seedPath = path.resolve(scriptDirectory, '../seeds/001_superadmin.sql');
const client = new Client({
    connectionString: config.db.url,
    ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
});

try {
    if (!config.db.url) {
        throw new Error('DATABASE_URL is required in backend/.env');
    }

    await client.connect();
    await client.query(await fs.readFile(seedPath, 'utf8'));
    console.log('Superadmin seed applied for lema@gmail.com.');
} catch (error) {
    console.error(`Superadmin seed failed: ${error.message}`);
    process.exitCode = 1;
} finally {
    await client.end().catch(() => {});
}
