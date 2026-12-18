import logger from '../utils/logger.js';
import { config } from '../config/env.js';

class AppError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
        this.isOperational = true;

        Error.captureStackTrace(this, this.constructor);
    }
}

export const errorHandler = (err, req, res, next) => {
    err.statusCode = err.statusCode || 500;
    err.status = err.status || 'error';

    const isAuthError =
        err.name === 'JsonWebTokenError' ||
        err.name === 'TokenExpiredError' ||
        err.code === 'INVALID_TOKEN' ||
        err.code === 'TOKEN_EXPIRED' ||
        err.statusCode === 401;

    // Log expected auth failures as warnings without stack noise
    if (isAuthError) {
        logger.warn('Authentication failed:', {
            message: err.message,
            statusCode: err.statusCode,
            code: err.code,
            path: req.path,
            method: req.method,
        });
    } else {
        logger.error('Error occurred:', {
            message: err.message,
            statusCode: err.statusCode,
            stack: err.stack,
            path: req.path,
            method: req.method,
        });
    }

    // Joi validation error
    if (err.isJoi) {
        return res.status(400).json({
            success: false,
            error: {
                message: err.details[0].message,
                code: 'VALIDATION_ERROR',
                details: err.details.map(detail => ({
                    field: detail.path.join('.'),
                    message: detail.message,
                })),
            },
        });
    }

    // MySQL errors
    if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
            success: false,
            error: {
                message: 'A record with this information already exists',
                code: 'DUPLICATE_ENTRY',
            },
        });
    }

    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({
            success: false,
            error: {
                message: 'Referenced record does not exist',
                code: 'INVALID_REFERENCE',
            },
        });
    }

    // JWT errors
    if (err.name === 'JsonWebTokenError') {
        return res.status(401).json({
            success: false,
            error: {
                message: 'Invalid token',
                code: 'INVALID_TOKEN',
            },
        });
    }

    if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
            success: false,
            error: {
                message: 'Token expired',
                code: 'TOKEN_EXPIRED',
            },
        });
    }

    // Multer errors
    if (err.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                error: {
                    message: 'File size exceeds the maximum limit',
                    code: 'FILE_TOO_LARGE',
                },
            });
        }
    }

    // Default error response
    res.status(err.statusCode).json({
        success: false,
        error: {
            message: err.message || 'Internal server error',
            code: err.code || 'INTERNAL_ERROR',
            ...(config.env === 'development' && { stack: err.stack }),
        },
    });
};

export { AppError };
export default errorHandler;
