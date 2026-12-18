import { config } from './env.js';
import logger from '../utils/logger.js';
import dns from 'dns';

let pool;
let provider;

const isPostgresProvider = () => config.db.provider === 'postgres' || config.db.provider === 'supabase';
const resolvePoolMax = () => {
    if (Number.isInteger(config.db.pool?.max) && config.db.pool.max > 0) {
        return config.db.pool.max;
    }
    // Safer default for Supabase PgBouncer session mode to avoid exhausting client slots.
    return config.db.provider === 'supabase' ? 5 : 10;
};

const convertQuestionParamsToDollarParams = (sql = '') => {
    let index = 0;
    let inSingleQuote = false;
    let inDoubleQuote = false;
    let inLineComment = false;
    let inBlockComment = false;
    let out = '';

    for (let i = 0; i < sql.length; i += 1) {
        const char = sql[i];
        const nextChar = i + 1 < sql.length ? sql[i + 1] : '';

        if (!inSingleQuote && !inDoubleQuote && !inBlockComment && char === '-' && nextChar === '-') {
            inLineComment = true;
        }
        if (inLineComment && char === '\n') {
            inLineComment = false;
        }
        if (!inSingleQuote && !inDoubleQuote && !inLineComment && char === '/' && nextChar === '*') {
            inBlockComment = true;
        }
        if (inBlockComment && char === '*' && nextChar === '/') {
            inBlockComment = false;
            out += '*/';
            i += 1;
            continue;
        }
        if (inLineComment || inBlockComment) {
            out += char;
            continue;
        }

        if (char === '\'' && !inDoubleQuote) {
            inSingleQuote = !inSingleQuote;
            out += char;
            continue;
        }
        if (char === '"' && !inSingleQuote) {
            inDoubleQuote = !inDoubleQuote;
            out += char;
            continue;
        }
        if (char === '?' && !inSingleQuote && !inDoubleQuote) {
            index += 1;
            out += `$${index}`;
            continue;
        }
        out += char;
    }

    return out;
};

const hasUnsupportedPostgresSyntax = (sql = '') => {
    const patterns = [
        /\bON\s+DUPLICATE\s+KEY\b/i,
        /\bJSON_EXTRACT\s*\(/i,
        /\bJSON_UNQUOTE\s*\(/i,
        /\bIFNULL\s*\(/i,
        /\bDATE_FORMAT\s*\(/i,
    ];
    return patterns.some((pattern) => pattern.test(sql));
};

const normalizePostgresWriteResult = (sql, pgResult) => {
    const normalizedSql = String(sql || '').trim().toUpperCase();
    const isInsert = normalizedSql.startsWith('INSERT');
    if (isInsert) {
        return {
            insertId: pgResult?.rows?.[0]?.id ?? null,
            affectedRows: pgResult?.rowCount ?? 0,
        };
    }
    return {
        affectedRows: pgResult?.rowCount ?? 0,
    };
};

class PostgresConnectionWrapper {
    constructor(client) {
        this.client = client;
    }

    async beginTransaction() {
        await this.client.query('BEGIN');
    }

    async execute(sql, params = []) {
        if (hasUnsupportedPostgresSyntax(sql)) {
            throw new Error('Query uses MySQL-specific SQL syntax not yet supported in postgres mode.');
        }
        const convertedSql = convertQuestionParamsToDollarParams(sql);
        const normalizedSql = String(sql || '').trim().toUpperCase();
        const isInsert = normalizedSql.startsWith('INSERT');
        const hasReturning = /\bRETURNING\b/i.test(sql);
        const finalSql = isInsert && !hasReturning ? `${convertedSql} RETURNING id` : convertedSql;
        const result = await this.client.query(finalSql, params);
        if (normalizedSql.startsWith('SELECT') || normalizedSql.startsWith('WITH')) {
            return [result.rows];
        }
        return [normalizePostgresWriteResult(sql, result)];
    }

    async query(sql, params = []) {
        return this.execute(sql, params);
    }

    async commit() {
        await this.client.query('COMMIT');
    }

    async rollback() {
        await this.client.query('ROLLBACK');
    }

    release() {
        this.client.release();
    }

    async ping() {
        await this.client.query('SELECT 1');
    }
}

export const createPool = () => {
    if (!pool) {
        provider = isPostgresProvider() ? 'postgres' : 'mysql';
        if (provider === 'postgres') {
            // Lazy import keeps mysql-only installs working.
            // eslint-disable-next-line global-require
            const pgModulePromise = import('pg');
            pool = pgModulePromise.then(({ Pool }) => {
                const resolvedMax = resolvePoolMax();
                const pgConfig = {
                    host: config.db.host,
                    port: config.db.port,
                    user: config.db.user,
                    password: config.db.password,
                    database: config.db.database,
                    ssl: config.db.ssl ? { rejectUnauthorized: false } : false,
                    max: resolvedMax,
                    min: Math.max(0, Number(config.db.pool?.min || 0)),
                    idleTimeoutMillis: Math.max(1000, Number(config.db.pool?.idleTimeoutMs || 30000)),
                    connectionTimeoutMillis: Math.max(1000, Number(config.db.pool?.connectionTimeoutMs || 10000)),
                    maxUses: Math.max(0, Number(config.db.pool?.maxUses || 0)) || undefined,
                    allowExitOnIdle: false,
                    keepAlive: true,
                    lookup: (hostname, options, callback) => dns.lookup(hostname, { family: 4, all: false }, callback),
                };

                if (config.db.url) {
                    const parsed = new URL(config.db.url);
                    pgConfig.host = parsed.hostname;
                    pgConfig.port = parsed.port ? Number(parsed.port) : 5432;
                    pgConfig.user = decodeURIComponent(parsed.username || 'postgres');
                    pgConfig.password = decodeURIComponent(parsed.password || '');
                    pgConfig.database = decodeURIComponent((parsed.pathname || '/postgres').replace(/^\//, '') || 'postgres');
                }

                return new Pool(pgConfig);
            });
            logger.info({ provider: config.db.provider, poolMax: resolvePoolMax() }, 'Postgres connection pool configured');
        } else {
            // eslint-disable-next-line global-require
            const mysqlModulePromise = import('mysql2/promise');
            const resolvedMax = resolvePoolMax();
            pool = mysqlModulePromise.then((mysql) => mysql.default.createPool({
                host: config.db.host,
                port: config.db.port,
                user: config.db.user,
                password: config.db.password,
                database: config.db.database,
                charset: config.db.charset || 'utf8mb4',
                waitForConnections: true,
                connectionLimit: resolvedMax,
                queueLimit: 0,
                enableKeepAlive: true,
                keepAliveInitialDelay: 0,
            }));
            logger.info({ provider: config.db.provider, poolMax: resolvedMax, charset: config.db.charset || 'utf8mb4' }, 'MySQL connection pool configured');
        }
    }
    return pool;
};

export const getConnection = async () => {
    try {
        const resolvedPool = await createPool();
        if (provider === 'postgres') {
            const client = await resolvedPool.connect();
            return new PostgresConnectionWrapper(client);
        }
        const connection = await resolvedPool.getConnection();
        return connection;
    } catch (error) {
        logger.error('Error getting database connection:', error);
        throw error;
    }
};

export const query = async (sql, params) => {
    try {
        await createPool();
        if (provider === 'postgres') {
            if (hasUnsupportedPostgresSyntax(sql)) {
                throw new Error('Query uses MySQL-specific SQL syntax not yet supported in postgres mode.');
            }
            const resolvedPool = await createPool();
            const convertedSql = convertQuestionParamsToDollarParams(sql);
            const normalizedSql = String(sql || '').trim().toUpperCase();
            const isInsert = normalizedSql.startsWith('INSERT');
            const hasReturning = /\bRETURNING\b/i.test(sql);
            const finalSql = isInsert && !hasReturning ? `${convertedSql} RETURNING id` : convertedSql;
            const result = await resolvedPool.query(finalSql, params);
            if (normalizedSql.startsWith('SELECT') || normalizedSql.startsWith('WITH')) {
                return result.rows;
            }
            return normalizePostgresWriteResult(sql, result);
        }
        const resolvedPool = await createPool();
        const [results] = await resolvedPool.execute(sql, params);
        return results;
    } catch (error) {
        logger.error('Database query error:', error);
        throw error;
    }
};

export const testConnection = async () => {
    try {
        const connection = await getConnection();
        await connection.ping();
        connection.release();
        logger.info(`Database connection successful (${provider})`);
        return true;
    } catch (error) {
        logger.error('Database connection failed:', error);
        return false;
    }
};

export default { createPool, getConnection, query, testConnection };
