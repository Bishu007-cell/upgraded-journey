import Joi from 'joi';

// User validation schemas
export const registerSchema = Joi.object({
    email: Joi.string().email().required().messages({
        'string.email': 'Please provide a valid email address',
        'any.required': 'Email is required',
    }),
    password: Joi.string().min(6).required().messages({
        'string.min': 'Password must be at least 6 characters long',
        'any.required': 'Password is required',
    }),
    name: Joi.string().min(2).max(255).required().messages({
        'string.min': 'Name must be at least 2 characters long',
        'string.max': 'Name must not exceed 255 characters',
        'any.required': 'Name is required',
    }),
});

export const signupOtpRequestSchema = Joi.object({
    channel: Joi.string().valid('email', 'sms').default('email'),
    email: Joi.string().email().when('channel', { is: 'email', then: Joi.required(), otherwise: Joi.forbidden() }).messages({
        'string.email': 'Please provide a valid email address',
        'any.required': 'Email is required for email signup',
    }),
    phoneNumber: Joi.string().trim().pattern(/^\+?[1-9]\d{7,14}$/).when('channel', { is: 'sms', then: Joi.required(), otherwise: Joi.forbidden() }).messages({
        'string.pattern.base': 'Please provide a valid phone number in international format',
        'any.required': 'Phone number is required for SMS signup',
    }),
    password: Joi.string().min(6).required().messages({
        'string.min': 'Password must be at least 6 characters long',
        'any.required': 'Password is required',
    }),
    name: Joi.string().min(2).max(255).required().messages({
        'string.min': 'Name must be at least 2 characters long',
        'string.max': 'Name must not exceed 255 characters',
        'any.required': 'Name is required',
    }),
});

export const signupOtpVerifySchema = Joi.object({
    verificationId: Joi.number().integer().positive().required().messages({
        'any.required': 'Verification id is required',
    }),
    otpCode: Joi.string().pattern(/^\d{6}$/).required().messages({
        'string.pattern.base': 'OTP must be a 6-digit code',
        'any.required': 'OTP code is required',
    }),
});

export const loginSchema = Joi.object({
    identifier: Joi.string().trim().required().messages({
        'any.required': 'Email or phone number is required',
    }),
    password: Joi.string().required().messages({
        'any.required': 'Password is required',
    }),
});

export const forgotPasswordSchema = Joi.object({
    email: Joi.string().email().required().messages({
        'string.email': 'Please provide a valid email address',
        'any.required': 'Email is required',
    }),
});

export const resetPasswordSchema = Joi.object({
    token: Joi.string().min(32).required().messages({
        'string.min': 'Invalid reset token',
        'any.required': 'Reset token is required',
    }),
    newPassword: Joi.string().min(6).required().messages({
        'string.min': 'Password must be at least 6 characters long',
        'any.required': 'New password is required',
    }),
});

export const createTemplateSchema = Joi.object({
    templateName: Joi.string().trim().min(2).max(200).required().messages({
        'any.required': 'Template name is required',
        'string.min': 'Template name must be at least 2 characters',
        'string.max': 'Template name must be at most 200 characters',
    }),
    description: Joi.string().allow('', null).max(2000).optional(),
    isActive: Joi.boolean().optional(),
    includeSystemFields: Joi.boolean().optional(),
    copyCustomFieldsFrom: Joi.alternatives().try(
        Joi.number().integer().positive(),
        Joi.string().pattern(/^\d+$/)
    ).allow(null, '').optional(),
    approvalFrequency: Joi.string().valid('ONCE', 'WEEKLY', 'MONTHLY', 'YEARLY').optional(),
    requiredApprovalsPerPeriod: Joi.number().integer().min(1).max(31).optional(),
    groupId: Joi.number().integer().positive().allow(null).optional(),
    zoneId: Joi.number().integer().positive().allow(null).optional(),
    woredaId: Joi.number().integer().positive().allow(null).optional(),
}).custom((value, helpers) => {
    const hasZone = value.zoneId !== undefined && value.zoneId !== null && value.zoneId !== '';
    const hasWoreda = value.woredaId !== undefined && value.woredaId !== null && value.woredaId !== '';

    if ((hasZone && hasWoreda) || (!hasZone && !hasWoreda)) {
        return helpers.error('any.invalid');
    }

    return value;
}, 'Template owner validation').messages({
    'any.invalid': 'Provide exactly one owner unit: either zoneId or woredaId',
});

// Registration validation schema - flexible for dynamic forms
export const registrationSchema = Joi.object({
    templateId: Joi.number().integer().positive().required().messages({
        'number.base': 'Template ID must be a number',
        'any.required': 'Template ID is required',
    }),
    // Allow any additional fields for dynamic form data
}).unknown(true); // Allow unknown fields for dynamic form fields

// Partial registration schema for updates
export const updateRegistrationSchema = registrationSchema.fork(
    Object.keys(registrationSchema.describe().keys),
    (schema) => schema.optional()
);

// Pagination schema
export const getRegistrations = {
    query: Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(10),
        search: Joi.string().allow('').default(''),
        sex: Joi.string().allow('').default(''),
        educationLevel: Joi.string().allow('').default(''),
        sector: Joi.string().allow('').default(''),
        templateId: Joi.string().allow('').default(''),
        auditStatus: Joi.string().valid('', 'ALL', 'DRAFT', 'PENDING', 'PARTIALLY_APPROVED', 'APPROVED', 'REJECTED').default(''),
        createdBy: Joi.string().allow('').optional(),
        startDate: Joi.string().allow('').optional(),
        endDate: Joi.string().allow('').optional(),
        sortBy: Joi.string().valid('date_desc', 'date_asc', 'name_asc', 'name_desc', 'created_at', 'full_name', 'email', 'age').default('date_desc'),
        order: Joi.string().valid('asc', 'desc').default('desc'),
    }).unknown(true),
};
