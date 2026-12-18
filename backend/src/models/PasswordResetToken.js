import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class PasswordResetToken {
    static async create({ userId, tokenHash, expiresAt, requestedIp = null, requestedUserAgent = null }) {
        const sql = `
            INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip, requested_user_agent)
            VALUES (?, ?, ?, ?, ?)
        `;

        try {
            return await query(sql, [userId, tokenHash, expiresAt, requestedIp, requestedUserAgent]);
        } catch (error) {
            logger.error('Error creating password reset token:', error);
            throw error;
        }
    }

    static async invalidateActiveByUserId(userId) {
        const sql = `
            UPDATE password_reset_tokens
            SET used_at = NOW()
            WHERE user_id = ?
              AND used_at IS NULL
              AND expires_at > NOW()
        `;

        try {
            await query(sql, [userId]);
        } catch (error) {
            logger.error('Error invalidating active password reset tokens:', error);
            throw error;
        }
    }

    static async findActiveByTokenHash(tokenHash) {
        const sql = `
            SELECT id, user_id, token_hash, expires_at, used_at
            FROM password_reset_tokens
            WHERE token_hash = ?
              AND used_at IS NULL
              AND expires_at > NOW()
            LIMIT 1
        `;

        try {
            const rows = await query(sql, [tokenHash]);
            return rows[0] || null;
        } catch (error) {
            logger.error('Error finding password reset token by hash:', error);
            throw error;
        }
    }

    static async markUsed(id) {
        const sql = `
            UPDATE password_reset_tokens
            SET used_at = NOW()
            WHERE id = ?
        `;

        try {
            await query(sql, [id]);
        } catch (error) {
            logger.error('Error marking password reset token as used:', error);
            throw error;
        }
    }
}

export default PasswordResetToken;
