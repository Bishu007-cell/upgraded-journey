import { config } from '../config/env.js';
import logger from '../utils/logger.js';

const gatewayMessagesUrl = `${config.sms.baseUrl.replace(/\/$/, '')}/3rdparty/v1/messages`;
const gatewayTokenUrl = `${config.sms.baseUrl.replace(/\/$/, '')}/3rdparty/v1/auth/token`;
let tokenCache = null;

export class SmsService {
    static isEnabled() {
        return Boolean(config.sms.username && config.sms.password && config.sms.deviceId);
    }

    static async getJwtToken() {
        if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.token;

        const response = await fetch(gatewayTokenUrl, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${Buffer.from(`${config.sms.username}:${config.sms.password}`).toString('base64')}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({ scopes: ['messages:send'], ttl: 3600 }),
        });

        if (!response.ok) {
            const details = await response.text();
            throw new Error(`SMS gateway authentication failed (${response.status}): ${details.slice(0, 300)}`);
        }

        const data = await response.json();
        if (!data.access_token) throw new Error('SMS gateway did not return an access token');
        const expiresAt = data.expires_at ? Date.parse(data.expires_at) : Date.now() + 3_600_000;
        tokenCache = { token: data.access_token, expiresAt };
        return data.access_token;
    }

    static async sendSignupOtpSms({ phoneNumber, otpCode, ttlMinutes }) {
        if (!this.isEnabled()) {
            logger.warn('SMS gateway is not configured. Signup OTP SMS was not sent.');
            return false;
        }

        const useJwt = String(config.sms.authMode).toLowerCase() !== 'basic';
        const token = useJwt ? await this.getJwtToken() : null;
        const response = await fetch(gatewayMessagesUrl, {
            method: 'POST',
            headers: {
                Authorization: token
                    ? `Bearer ${token}`
                    : `Basic ${Buffer.from(`${config.sms.username}:${config.sms.password}`).toString('base64')}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                phoneNumbers: [phoneNumber],
                textMessage: {
                    text: `${config.sms.senderName}: Your verification code is ${otpCode}. It expires in ${ttlMinutes} minutes.`,
                },
                simNumber: config.sms.simNumber,
            }),
        });

        if (!response.ok) {
            const details = await response.text();
            throw new Error(`SMS gateway rejected the message (${response.status}): ${details.slice(0, 300)}`);
        }

        const result = await response.json().catch(() => ({}));
        logger.info({
            recipient: phoneNumber,
            messageId: result?.id || null,
            simNumber: config.sms.simNumber,
        }, 'Signup OTP SMS accepted by SMSGate');
        return true;
    }
}

export default SmsService;
