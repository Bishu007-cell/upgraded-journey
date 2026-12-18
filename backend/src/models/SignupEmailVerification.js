import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class SignupEmailVerification {
    static async invalidateActiveByEmail(email) {
        const sql = `
            UPDATE signup_email_verifications
            SET verified_at = NOW()
            WHERE email = ?
              AND verified_at IS NULL
              AND expires_at > NOW()
        `;

        try {
            await query(sql, [email]);
        } catch (error) {
            logger.error('Error invalidating active signup verifications:', error);
            throw error;
        }
    }

    static async invalidateActiveByContact({ email = null, phoneNumber = null }) {
        const column = email ? 'email' : 'phone_number';
        const value = email || phoneNumber;
        await query(`UPDATE signup_email_verifications SET verified_at = NOW() WHERE ${column} = ? AND verified_at IS NULL AND expires_at > NOW()`, [value]);
    }

    static async create({ email = null, phoneNumber = null, channel = 'email', name, passwordHash, otpHash, expiresAt, requestedIp = null, requestedUserAgent = null, maxAttempts = 5 }) {
        const sql = `
            INSERT INTO signup_email_verifications (
                email, phone_number, channel, name, password_hash, otp_hash, expires_at, requested_ip, requested_user_agent, max_attempts
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        try {
            return await query(sql, [email, phoneNumber, channel, name, passwordHash, otpHash, expiresAt, requestedIp, requestedUserAgent, maxAttempts]);
        } catch (error) {
            logger.error('Error creating signup verification record:', error);
            throw error;
        }
    }

    static async findActiveById(id) {
        const sql = `
            SELECT *
            FROM signup_email_verifications
            WHERE id = ?
              AND verified_at IS NULL
              AND expires_at > NOW()
            LIMIT 1
        `;

        try {
            const rows = await query(sql, [id]);
            return rows[0] || null;
        } catch (error) {
            logger.error('Error finding active signup verification by id:', error);
            throw error;
        }
    }

    static async incrementAttempts(id) {
        const sql = `
            UPDATE signup_email_verifications
            SET attempts = attempts + 1
            WHERE id = ?
        `;

        try {
            await query(sql, [id]);
        } catch (error) {
            logger.error('Error incrementing signup verification attempts:', error);
            throw error;
        }
    }

    static async markVerified(id) {
        const sql = `
            UPDATE signup_email_verifications
            SET verified_at = NOW()
            WHERE id = ?
        `;

        try {
            await query(sql, [id]);
        } catch (error) {
            logger.error('Error marking signup verification as verified:', error);
            throw error;
        }
    }
}

export default SignupEmailVerification;
