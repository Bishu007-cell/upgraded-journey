import { AuthService } from '../services/authService.js';
import { AppError } from '../middleware/errorHandler.js';

export const register = async (req, res, next) => {
    try {
        const user = await AuthService.register(req.body);

        res.status(201).json({
            success: true,
            message: 'User registered successfully',
            user,
        });
    } catch (error) {
        next(error);
    }
};

export const requestSignupOtp = async (req, res, next) => {
    try {
        const result = await AuthService.requestSignupOtp({
            channel: req.body.channel,
            email: req.body.email,
            phoneNumber: req.body.phoneNumber,
            password: req.body.password,
            name: req.body.name,
            ipAddress: req.ip || null,
            userAgent: req.headers['user-agent'] || null,
        });

        res.status(200).json({
            success: true,
            message: 'Verification code sent to your email.',
            verificationId: result.verificationId,
            ...(result.otpCode ? { otpCode: result.otpCode } : {}),
        });
    } catch (error) {
        next(error);
    }
};

export const verifySignupOtp = async (req, res, next) => {
    try {
        const user = await AuthService.verifySignupOtp({
            verificationId: req.body.verificationId,
            otpCode: req.body.otpCode,
        });

        res.status(201).json({
            success: true,
            message: 'Account verified successfully. You can now sign in.',
            user,
        });
    } catch (error) {
        next(error);
    }
};

export const login = async (req, res, next) => {
    try {
        const result = await AuthService.login(req.body);

        res.status(200).json({
            success: true,
            message: 'Login successful',
            ...result,
        });
    } catch (error) {
        next(error);
    }
};

export const refreshToken = async (req, res, next) => {
    try {
        const { refreshToken } = req.body;

        if (!refreshToken) {
            throw new AppError('Refresh token is required', 400);
        }

        const result = await AuthService.refreshToken(refreshToken);

        res.status(200).json({
            success: true,
            ...result,
        });
    } catch (error) {
        next(error);
    }
};

export const logout = async (req, res, next) => {
    try {
        const { refreshToken } = req.body;

        if (refreshToken) {
            await AuthService.logout(refreshToken);
        }

        res.status(200).json({
            success: true,
            message: 'Logout successful',
        });
    } catch (error) {
        next(error);
    }
};

export const getMe = async (req, res, next) => {
    try {
        const { User } = await import('../models/User.js');
        const { Organization } = await import('../models/Organization.js');
        const user = await User.findById(req.user.id);

        if (!user) {
            throw new AppError('User not found', 404);
        }

        const department = user.department_id ? await Organization.getDepartmentById(user.department_id) : null;

        res.status(200).json({
            success: true,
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
        });
    } catch (error) {
        next(error);
    }
};

export const forgotPassword = async (req, res, next) => {
    try {
        const result = await AuthService.forgotPassword({
            email: req.body.email,
            ipAddress: req.ip || null,
            userAgent: req.headers['user-agent'] || null,
        });

        res.status(200).json({
            success: true,
            message: 'If an account with that email exists, a password reset link has been sent.',
            ...(result.resetUrl ? { resetUrl: result.resetUrl } : {}),
        });
    } catch (error) {
        next(error);
    }
};

export const validateResetToken = async (req, res, next) => {
    try {
        const token = String(req.query.token || '');
        const result = await AuthService.validateResetToken(token);

        res.status(200).json({
            success: true,
            valid: result.valid,
        });
    } catch (error) {
        next(error);
    }
};

export const resetPassword = async (req, res, next) => {
    try {
        await AuthService.resetPassword({
            token: req.body.token,
            newPassword: req.body.newPassword,
        });

        res.status(200).json({
            success: true,
            message: 'Password reset successful. Please sign in with your new password.',
        });
    } catch (error) {
        next(error);
    }
};
