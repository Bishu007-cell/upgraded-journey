import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { config } from '../src/config/env.js';

const { Client } = pg;
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationDirectory = path.resolve(scriptDirectory, '../migrations');
const migrationPath = path.resolve(migrationDirectory, 'optimized/001_initial_schema.sql');
const client = new Client({
    connectionString: config.db.url,
    ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
});

try {
    if (!config.db.url) {
        throw new Error('DATABASE_URL is required in backend/.env');
    }

    const migration = await fs.readFile(migrationPath, 'utf8');
    await client.connect();
    await client.query(migration);
    const followUpMigrations = (await fs.readdir(migrationDirectory))
        .filter((file) => /^(0(3[2-9]|4[0-9])|05[0-9])_.*_pg\.sql$/.test(file))
        .sort();

    for (const file of followUpMigrations) {
        await client.query(await fs.readFile(path.join(migrationDirectory, file), 'utf8'));
    }

    const databaseName = new URL(config.db.url).pathname.replace(/^\//, '') || config.db.database;
    console.log(`Optimized PostgreSQL schema and ${followUpMigrations.length} PostgreSQL follow-up migrations applied to ${databaseName}.`);
} catch (error) {
    console.error(`Optimized PostgreSQL schema migration failed: ${error.message}`);
    process.exitCode = 1;
} finally {
    await client.end().catch(() => {});
}
