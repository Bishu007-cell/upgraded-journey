import { config } from '../config/env.js';
import logger from '../utils/logger.js';

let transporterPromise = null;

const hasSmtpConfig = () => {
    return !!(config.mail.host && config.mail.user && config.mail.pass && config.mail.from);
};

const getTransporter = async () => {
    if (!hasSmtpConfig()) {
        return null;
    }

    if (!transporterPromise) {
        transporterPromise = import('nodemailer').then(({ default: nodemailer }) => {
            return nodemailer.createTransport({
                host: config.mail.host,
                port: config.mail.port,
                secure: config.mail.secure,
                auth: {
                    user: config.mail.user,
                    pass: config.mail.pass,
                },
            });
        });
    }

    return transporterPromise;
};

export class EmailService {
    static isEnabled() {
        return hasSmtpConfig();
    }

    static async sendPasswordResetEmail({ toEmail, toName = '', resetUrl, ttlMinutes }) {
        const transporter = await getTransporter();
        if (!transporter) {
            logger.warn('SMTP is not configured. Password reset email was not sent.');
            return false;
        }

        const safeName = String(toName || '').trim();
        const subject = 'Reset your password';
        const text = [
            safeName ? `Hi ${safeName},` : 'Hello,',
            '',
            'We received a request to reset your password.',
            `Use this link to reset it (valid for ${ttlMinutes} minutes):`,
            resetUrl,
            '',
            'If you did not request this, you can ignore this email.',
        ].join('\n');

        const html = `
            <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.5;">
              <p>${safeName ? `Hi ${safeName},` : 'Hello,'}</p>
              <p>We received a request to reset your password.</p>
              <p>
                Use this link to reset it (valid for ${ttlMinutes} minutes):<br />
                <a href="${resetUrl}" target="_blank" rel="noopener noreferrer">Reset Password</a>
              </p>
              <p>If you did not request this, you can ignore this email.</p>
            </div>
        `;

        await transporter.sendMail({
            from: config.mail.from,
            to: toEmail,
            subject,
            text,
            html,
        });

        return true;
    }

    static async sendSignupOtpEmail({ toEmail, toName = '', otpCode, ttlMinutes }) {
        const transporter = await getTransporter();
        if (!transporter) {
            logger.warn('SMTP is not configured. Signup OTP email was not sent.');
            return false;
        }

        const safeName = String(toName || '').trim();
        const subject = 'Verify your account';
        const text = [
            safeName ? `Hi ${safeName},` : 'Hello,',
            '',
            'Use this one-time code to verify your account:',
            otpCode,
            '',
            `This code expires in ${ttlMinutes} minutes.`,
            'If you did not request this, you can ignore this email.',
        ].join('\n');

        const html = `
            <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.5;">
              <p>${safeName ? `Hi ${safeName},` : 'Hello,'}</p>
              <p>Use this one-time code to verify your account:</p>
              <p style="font-size: 24px; font-weight: 700; letter-spacing: 4px;">${otpCode}</p>
              <p>This code expires in ${ttlMinutes} minutes.</p>
              <p>If you did not request this, you can ignore this email.</p>
            </div>
        `;

        await transporter.sendMail({
            from: config.mail.from,
            to: toEmail,
            subject,
            text,
            html,
        });

        return true;
    }
}

export default EmailService;
