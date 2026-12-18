import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { User } from '../models/User.js';
import { PasswordResetToken } from '../models/PasswordResetToken.js';
import { SignupEmailVerification } from '../models/SignupEmailVerification.js';
import { EmailService } from './emailService.js';
import { SmsService } from './smsService.js';
import { config } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Organization } from '../models/Organization.js';
import logger from '../utils/logger.js';

// In-memory refresh token store (use Redis in production)
const refreshTokens = new Set();

export class AuthService {
    static generateOtpCode() {
        return `${Math.floor(100000 + Math.random() * 900000)}`;
    }

    static buildPasswordResetUrl(rawToken) {
        const baseUrl = config.auth.passwordResetBaseUrl || 'http://localhost:5173/reset-password';
        const separator = baseUrl.includes('?') ? '&' : '?';
        return `${baseUrl}${separator}token=${encodeURIComponent(rawToken)}`;
    }

    static revokeRefreshTokensByUserId(userId) {
        if (!userId) return;
        for (const token of Array.from(refreshTokens)) {
            try {
                const decoded = jwt.decode(token);
                if (decoded?.id === userId) {
                    refreshTokens.delete(token);
                }
            } catch {
                refreshTokens.delete(token);
            }
        }
    }

    static async register({ email, password, name }) {
        // Check if user already exists
        const existingUser = await User.findByEmail(email);
        if (existingUser) {
            throw new AppError('User with this email already exists', 409);
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Create user
        const userId = await User.create({
            email,
            passwordHash,
            name,
            role: 'user',
        });

        // Get created user
        const user = await User.findById(userId);

        logger.info(`User registered successfully: ${email}`);

        return {
            id: user.id,
            email: user.email,
            phoneNumber: user.phone_number,
            name: user.name,
            role: user.role,
            zoneId: user.zone_id ?? null,
            woredaId: user.woreda_id ?? null,
            departmentId: user.department_id ?? null,
        };
    }

    static async requestSignupOtp({ channel = 'email', email = null, phoneNumber = null, password, name, ipAddress = null, userAgent = null }) {
        const normalizedEmail = email ? String(email).trim().toLowerCase() : null;
        const normalizedPhone = phoneNumber
            ? (() => {
                const compact = String(phoneNumber).replace(/[\s().-]/g, '');
                return compact.startsWith('+') ? compact : `+${compact}`;
            })()
            : null;
        const existingUser = normalizedEmail
            ? await User.findByEmail(normalizedEmail)
            : await User.findByPhone(normalizedPhone);
        if (existingUser) {
            throw new AppError('User with this contact already exists', 409);
        }

        if (channel === 'sms' && !SmsService.isEnabled()) {
            throw new AppError('SMS signup is not configured', 503);
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const otpCode = this.generateOtpCode();
        const otpHash = crypto.createHash('sha256').update(otpCode).digest('hex');
        const ttlMinutes = Math.max(3, Number(config.auth.signupOtpTtlMinutes || 10));
        const maxAttempts = Math.max(1, Number(config.auth.signupOtpMaxAttempts || 5));
        const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

        await SignupEmailVerification.invalidateActiveByContact({ email: normalizedEmail, phoneNumber: normalizedPhone });
        const created = await SignupEmailVerification.create({
            email: normalizedEmail,
            phoneNumber: normalizedPhone,
            channel,
            name,
            passwordHash,
            otpHash,
            expiresAt,
            requestedIp: ipAddress,
            requestedUserAgent: userAgent,
            maxAttempts,
        });
        const verificationId = created?.insertId;

        const sent = channel === 'sms'
            ? await SmsService.sendSignupOtpSms({ phoneNumber: normalizedPhone, otpCode, ttlMinutes })
            : await EmailService.sendSignupOtpEmail({ toEmail: normalizedEmail, toName: name || '', otpCode, ttlMinutes });
        if (!sent) {
            logger.info(`Signup OTP generated for ${normalizedEmail || normalizedPhone}`);
        }

        return {
            verificationId,
            ...(config.auth.signupOtpDebugExposeCode ? { otpCode } : {}),
        };
    }

    static async verifySignupOtp({ verificationId, otpCode }) {
        const parsedId = Number(verificationId);
        if (!parsedId || parsedId < 1) {
            throw new AppError('Invalid verification request', 400);
        }
        if (!/^\d{6}$/.test(String(otpCode || ''))) {
            throw new AppError('Invalid OTP code', 400);
        }

        const verification = await SignupEmailVerification.findActiveById(parsedId);
        if (!verification) {
            throw new AppError('OTP is invalid or expired', 400);
        }
        if (Number(verification.attempts || 0) >= Number(verification.max_attempts || 5)) {
            throw new AppError('Maximum OTP attempts exceeded', 400);
        }

        const incomingHash = crypto.createHash('sha256').update(String(otpCode)).digest('hex');
        if (incomingHash !== verification.otp_hash) {
            await SignupEmailVerification.incrementAttempts(parsedId);
            throw new AppError('Invalid OTP code', 400);
        }

        const existingUser = verification.email
            ? await User.findByEmail(verification.email)
            : await User.findByPhone(verification.phone_number);
        if (existingUser) {
            throw new AppError('User with this email already exists', 409);
        }

        const userId = await User.create({
            email: verification.email,
            phoneNumber: verification.phone_number,
            passwordHash: verification.password_hash,
            name: verification.name,
            role: 'user',
        });
        await SignupEmailVerification.markVerified(parsedId);
        const user = await User.findById(userId);

        return {
            id: user.id,
            email: user.email,
            phoneNumber: user.phone_number,
            name: user.name,
            role: user.role,
            zoneId: user.zone_id ?? null,
            woredaId: user.woreda_id ?? null,
            departmentId: user.department_id ?? null,
        };
    }

    static async login({ identifier, email, password }) {
        // Find user
        const loginIdentifier = identifier || email;
        const user = await User.findByIdentifier(loginIdentifier);
        if (!user) {
            throw new AppError('Invalid email or password', 401);
        }

        // Verify password
        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if (!isPasswordValid) {
            throw new AppError('Invalid email or password', 401);
        }

        // Generate tokens
        const token = this.generateToken(user);
        const refreshToken = this.generateRefreshToken(user);

        // Store refresh token
        refreshTokens.add(refreshToken);

        // Update last login
        await User.updateLastLogin(user.id);

        // This would ideally have IP/UA but they're not passed to the service
        // We'll update usage in controller or just log without them for now
        await ActivityLog.create({
            userId: user.id,
            action: 'LOGIN',
            resourceType: 'auth',
            resourceName: user.name
        });

        logger.info(`User logged in: ${loginIdentifier}`);

        const department = user.department_id ? await Organization.getDepartmentById(user.department_id) : null;

        return {
            token,
            refreshToken,
            user: {
                id: user.id,
                email: user.email,
                phoneNumber: user.phone_number,
                name: user.name,
                role: user.role,
                zoneId: user.zone_id ?? null,
                woredaId: user.woreda_id ?? null,
                departmentId: user.department_id ?? null,
                departmentName: department?.name ?? null,
                departmentLogoUrl: department?.logo_url ?? null,
            },
        };
    }

    static async refreshToken(oldRefreshToken) {
        // Verify refresh token exists
        if (!refreshTokens.has(oldRefreshToken)) {
            throw new AppError('Invalid refresh token', 401);
        }

        try {
            // Verify refresh token
            const decoded = jwt.verify(oldRefreshToken, config.jwt.refreshSecret);

            // Get user
            const user = await User.findById(decoded.id);
            if (!user) {
                throw new AppError('User not found', 404);
            }

            // Generate new access token
            const token = this.generateToken(user);

            logger.info(`Token refreshed for user: ${user.email}`);

            return { token };
        } catch (error) {
            // Remove invalid refresh token
            refreshTokens.delete(oldRefreshToken);
            throw new AppError('Invalid or expired refresh token', 401);
        }
    }

    static async logout(refreshToken) {
        // Remove refresh token
        refreshTokens.delete(refreshToken);

        // For logout, we might NOT HAVE the userId easily if the token is already deleted or not passed
        // We'll trust the caller to pass it if possible, or skip for now if not available easily.
        // Actually we can decode the refreshToken to get the userId
        try {
            const decoded = jwt.decode(refreshToken);
            if (decoded && decoded.id) {
                // Fetch user name for the log
                const user = await User.findById(decoded.id);
                await ActivityLog.create({
                    userId: decoded.id,
                    action: 'LOGOUT',
                    resourceType: 'auth',
                    resourceName: user?.name || 'Unknown'
                });
            }
        } catch (e) {
            logger.error('Failed to log logout activity:', e);
        }

        logger.info('User logged out');
        return true;
    }

    static async forgotPassword({ email, ipAddress = null, userAgent = null }) {
        const user = await User.findByEmail(email);
        if (!user) {
            // Prevent user enumeration
            return { accepted: true };
        }

        await PasswordResetToken.invalidateActiveByUserId(user.id);

        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const ttlMinutes = Math.max(5, Number(config.auth.passwordResetTokenTtlMinutes || 30));
        const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

        await PasswordResetToken.create({
            userId: user.id,
            tokenHash,
            expiresAt,
            requestedIp: ipAddress,
            requestedUserAgent: userAgent,
        });

        const resetUrl = this.buildPasswordResetUrl(rawToken);
        const sent = await EmailService.sendPasswordResetEmail({
            toEmail: user.email,
            toName: user.name || '',
            resetUrl,
            ttlMinutes,
        });
        if (sent) {
            logger.info(`Password reset email sent to ${email}`);
        } else {
            logger.info(`Password reset link generated for ${email}: ${resetUrl}`);
        }

        return {
            accepted: true,
            ...(config.auth.passwordResetDebugExposeLink ? { resetUrl } : {}),
        };
    }

    static async validateResetToken(rawToken) {
        if (!rawToken || rawToken.length < 32) {
            return { valid: false };
        }

        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const tokenRecord = await PasswordResetToken.findActiveByTokenHash(tokenHash);
        return { valid: !!tokenRecord };
    }

    static async resetPassword({ token, newPassword }) {
        if (!token || token.length < 32) {
            throw new AppError('Invalid or expired reset token', 400);
        }
        if (!newPassword || String(newPassword).length < 6) {
            throw new AppError('Password must be at least 6 characters long', 400);
        }

        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const tokenRecord = await PasswordResetToken.findActiveByTokenHash(tokenHash);

        if (!tokenRecord) {
            throw new AppError('Invalid or expired reset token', 400);
        }

        const passwordHash = await bcrypt.hash(newPassword, 10);
        await User.update(tokenRecord.user_id, { passwordHash });
        await PasswordResetToken.markUsed(tokenRecord.id);
        await PasswordResetToken.invalidateActiveByUserId(tokenRecord.user_id);
        this.revokeRefreshTokensByUserId(tokenRecord.user_id);

        try {
            const user = await User.findById(tokenRecord.user_id);
            await ActivityLog.create({
                userId: tokenRecord.user_id,
                action: 'PASSWORD_RESET',
                resourceType: 'auth',
                resourceName: user?.name || user?.email || 'Unknown',
            });
        } catch (error) {
            logger.warn('Failed to write PASSWORD_RESET activity log:', error?.message || error);
        }

        return { success: true };
    }

    static generateToken(user) {
        return jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                zone_id: user.zone_id ?? null,
                woreda_id: user.woreda_id ?? null,
                department_id: user.department_id ?? null,
            },
            config.jwt.secret,
            { expiresIn: config.jwt.expiresIn }
        );
    }

    static generateRefreshToken(user) {
        return jwt.sign(
            {
                id: user.id,
                email: user.email,
            },
            config.jwt.refreshSecret,
            { expiresIn: config.jwt.refreshExpiresIn }
        );
    }
}

export default AuthService;
