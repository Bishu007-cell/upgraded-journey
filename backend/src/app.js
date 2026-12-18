import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import logger from './utils/logger.js';
import errorHandler from './middleware/errorHandler.js';

// Import routes
import authRoutes from './routes/authRoutes.js';
import registrationRoutes from './routes/registrationRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import formOptionRoutes from './routes/formOptionRoutes.js';
import formTemplateRoutes from './routes/formTemplateRoutes.js';
import formFieldRoutes from './routes/formFieldRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import organizationRoutes from './routes/organizationRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import zoneAuditRoutes from './routes/zoneAuditRoutes.js';
import woredaSubmissionRoutes from './routes/woredaSubmissionRoutes.js';
import zoneReliabilityRoutes from './routes/zoneReliabilityRoutes.js';
import budgetingRoutes from './routes/budgetingRoutes.js';

const app = express();

// Security middleware
app.use(helmet());

// CORS configuration
const allowedOrigins = config.cors.origin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const isAllowedVercelPreviewOrigin = (origin) => {
    try {
        const { hostname, protocol } = new URL(origin);
        return protocol === 'https:' && hostname.endsWith('.vercel.app');
    } catch {
        return false;
    }
};

const isLocalDevOrigin = (origin) => {
    if (config.env === 'production') return false;
    try {
        const { hostname, protocol } = new URL(origin);
        if (protocol !== 'http:' && protocol !== 'https:') return false;
        if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true;
        if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
        if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
        if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
        return false;
    } catch {
        return false;
    }
};

const isAllowedOrigin = (origin) => {
    const normalizedOrigin = origin.replace(/\/+$/, '');
    return (
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(normalizedOrigin) ||
        isAllowedVercelPreviewOrigin(normalizedOrigin) ||
        isLocalDevOrigin(normalizedOrigin)
    );
};

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        if (isAllowedOrigin(origin)) {
            callback(null, true);
        } else {
            logger.warn(`CORS blocked request from origin: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
}));

// Rate limiting
const limiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.maxRequests,
    message: {
        success: false,
        error: {
            message: 'Too many requests, please try again later',
            code: 'RATE_LIMIT_EXCEEDED',
        },
    },
    standardHeaders: true,
    legacyHeaders: false,
});

app.use(limiter);

// Body parsing middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// HTTP request logging
if (config.env === 'development') {
    app.use(morgan('dev'));
} else {
    app.use(morgan('combined', {
        stream: {
            write: (message) => logger.info(message.trim()),
        },
    }));
}

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Server is running',
        timestamp: new Date().toISOString(),
    });
});

// API routes
app.use(`${config.apiPrefix}/auth`, authRoutes);
app.use(`${config.apiPrefix}/registrations`, registrationRoutes);
app.use(`${config.apiPrefix}/upload`, uploadRoutes);
app.use(`${config.apiPrefix}/form-options`, formOptionRoutes);
app.use(`${config.apiPrefix}/form-templates`, formTemplateRoutes);
app.use(`${config.apiPrefix}/form-fields`, formFieldRoutes);
app.use(`${config.apiPrefix}/admin`, adminRoutes);
app.use(`${config.apiPrefix}/organization`, organizationRoutes);
app.use(`${config.apiPrefix}/activity`, activityRoutes);
app.use(`${config.apiPrefix}/zone/audit`, zoneAuditRoutes);
app.use(`${config.apiPrefix}/woreda`, woredaSubmissionRoutes);
app.use(`${config.apiPrefix}/zone/reliability`, zoneReliabilityRoutes);
app.use(`${config.apiPrefix}/budgeting`, budgetingRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: {
            message: 'Route not found',
            code: 'NOT_FOUND',
        },
    });
});

// Global error handler (must be last)
app.use(errorHandler);

export default app;
