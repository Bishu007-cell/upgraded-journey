import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { AppError } from './errorHandler.js';
import logger from '../utils/logger.js';
import { User } from '../models/User.js';

const AUTH_SCOPE_CACHE_TTL_MS = 30000;
const authScopeCache = new Map();

const getCachedUserScope = (userId) => {
    const key = String(userId || '');
    if (!key) return null;
    const entry = authScopeCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        authScopeCache.delete(key);
        return null;
    }
    return entry.user;
};

const setCachedUserScope = (user) => {
    if (!user?.id) return;
    const key = String(user.id);
    authScopeCache.set(key, {
        user,
        expiresAt: Date.now() + AUTH_SCOPE_CACHE_TTL_MS,
    });
};

export const authenticate = async (req, res, next) => {
    try {
        // Get token from header
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new AppError('No token provided', 401);
        }

        const token = authHeader.split(' ')[1];

        // Verify token
        const decoded = jwt.verify(token, config.jwt.secret);

        // Hydrate scope from DB with short cache to avoid stale claims and reduce DB load.
        let dbUser = getCachedUserScope(decoded.id);
        if (!dbUser) {
            dbUser = await User.findById(decoded.id);
            if (dbUser) setCachedUserScope(dbUser);
        }
        if (!dbUser || dbUser.is_active === false) {
            throw new AppError('User not found or inactive', 401);
        }

        req.user = {
            id: dbUser.id,
            email: dbUser.email,
            phoneNumber: dbUser.phone_number,
            role: dbUser.role,
            zone_id: dbUser.zone_id ?? null,
            woreda_id: dbUser.woreda_id ?? null,
            department_id: dbUser.department_id ?? null,
        };

        logger.debug(`User authenticated: ${decoded.email}`);
        next();
    } catch (error) {
        if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
            next(error);
        } else {
            next(new AppError('Authentication failed', 401));
        }
    }
};

export const authorize = (...roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return next(new AppError('User not authenticated', 401));
        }

        if (!roles.includes(req.user.role)) {
            return next(new AppError('You do not have permission to perform this action', 403));
        }

        next();
    };
};
