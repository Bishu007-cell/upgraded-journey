import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultEnvPath = path.resolve(__dirname, '../../.env');
const requestedEnvFile = process.env.ENV_FILE;
const resolvedEnvPath = requestedEnvFile
    ? (path.isAbsolute(requestedEnvFile)
        ? requestedEnvFile
        : path.resolve(__dirname, '../../', requestedEnvFile))
    : defaultEnvPath;
dotenv.config({ path: resolvedEnvPath });

export const config = {
    env: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '', 10) || 5000,
    apiPrefix: process.env.API_PREFIX || '/api',

    db: {
        provider: (process.env.DB_PROVIDER || 'mysql').toLowerCase(),
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'registration_db',
        url: process.env.DATABASE_URL || '',
        charset: process.env.DB_CHARSET || 'utf8mb4',
        collation: process.env.DB_COLLATION || 'utf8mb4_unicode_ci',
        ssl:
            String(process.env.DB_SSL || '')
                .trim()
                .toLowerCase() === 'true',
        pool: {
            max: parseInt(process.env.DB_POOL_MAX || '', 10) || null,
            min: parseInt(process.env.DB_POOL_MIN || '', 10) || 0,
            idleTimeoutMs: parseInt(process.env.DB_POOL_IDLE_TIMEOUT_MS || '', 10) || 30000,
            connectionTimeoutMs: parseInt(process.env.DB_POOL_CONNECTION_TIMEOUT_MS || '', 10) || 10000,
            maxUses: parseInt(process.env.DB_POOL_MAX_USES || '', 10) || 0,
        },
    },

    jwt: {
        secret: process.env.JWT_SECRET || 'your_jwt_secret',
        expiresIn: process.env.JWT_EXPIRES_IN || '1h',
        refreshSecret: process.env.JWT_REFRESH_SECRET || 'your_refresh_secret',
        refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    },

    auth: {
        passwordResetTokenTtlMinutes: parseInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES || '', 10) || 30,
        passwordResetBaseUrl: process.env.PASSWORD_RESET_BASE_URL || 'http://localhost:5173/reset-password',
        passwordResetDebugExposeLink:
            String(process.env.PASSWORD_RESET_DEBUG_EXPOSE_LINK || '')
                .trim()
                .toLowerCase() === 'true',
        signupOtpTtlMinutes: parseInt(process.env.SIGNUP_OTP_TTL_MINUTES || '', 10) || 10,
        signupOtpMaxAttempts: parseInt(process.env.SIGNUP_OTP_MAX_ATTEMPTS || '', 10) || 5,
        signupOtpDebugExposeCode:
            String(process.env.SIGNUP_OTP_DEBUG_EXPOSE_CODE || '')
                .trim()
                .toLowerCase() === 'true',
    },

    mail: {
        host: process.env.SMTP_HOST || '',
        port: parseInt(process.env.SMTP_PORT || '', 10) || 587,
        secure:
            String(process.env.SMTP_SECURE || '')
                .trim()
                .toLowerCase() === 'true',
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || '',
        from: process.env.SMTP_FROM || 'no-reply@localhost',
    },

    sms: {
        baseUrl: process.env.SMS_GATEWAY_URL || 'https://api.sms-gate.app',
        username: process.env.SMS_GATEWAY_USERNAME || '',
        password: process.env.SMS_GATEWAY_PASSWORD || '',
        deviceId: process.env.SMS_GATEWAY_DEVICE_ID || '',
        senderName: process.env.SMS_GATEWAY_SENDER_NAME || 'Registration System',
        senderPhone: process.env.SMS_GATEWAY_SENDER_PHONE || '',
        simNumber: parseInt(process.env.SMS_GATEWAY_SIM_NUMBER || '', 10) || 1,
        authMode: process.env.SMS_GATEWAY_AUTH_MODE || 'jwt',
    },

    cors: {
        origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    },

    upload: {
        maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 5242880, // 5MB
        uploadDir: process.env.UPLOAD_DIR || './uploads',
    },

    pdf: {
        fontPath: process.env.PDF_FONT_PATH || '',
        fontBoldPath: process.env.PDF_FONT_BOLD_PATH || '',
        watermarkPath: process.env.PDF_WATERMARK_PATH || '',
        watermarkOpacity: Number.isFinite(Number(process.env.PDF_WATERMARK_OPACITY))
            ? Number(process.env.PDF_WATERMARK_OPACITY)
            : 0.08,
    },

    rateLimit: {
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 60000, // 1 minute
        maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 500,
    },

    runtime: {
        envPath: resolvedEnvPath,
    },

    features: {
        enableZoneAuditSqlBulk:
            String(process.env.ENABLE_ZONE_AUDIT_SQL_BULK || 'false')
                .trim()
                .toLowerCase() === 'true',
    },
};
