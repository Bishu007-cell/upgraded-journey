import { createPool } from './src/config/database.js';
import logger from './src/utils/logger.js';
import fs from 'fs/promises';
import path from 'path';

// Override logger to console for this script
logger.info = console.log;
logger.error = console.error;

const verifySchema = async () => {
    const pool = createPool();
    let connection;

    try {
        console.log('Connecting to database...');
        connection = await pool.getConnection();
        console.log('Connected successfully.');

        // Helper to check table existence
        const checkTable = async (tableName) => {
            const [rows] = await connection.query(`SHOW TABLES LIKE '${tableName}'`);
            if (rows.length > 0) {
                console.log(`✅ Table '${tableName}' exists.`);
                return true;
            } else {
                console.error(`❌ Table '${tableName}' MISSING.`);
                return false;
            }
        };

        // Helper to check column existence
        const checkColumn = async (tableName, columnName) => {
            const [rows] = await connection.query(`SHOW COLUMNS FROM ${tableName} LIKE '${columnName}'`);
            if (rows.length > 0) {
                console.log(`   ✅ Column '${tableName}.${columnName}' exists.`);
            } else {
                console.error(`   ❌ Column '${tableName}.${columnName}' MISSING.`);
            }
        };

        console.log('\n--- Verifying Schema Structure ---');

        const tables = [
            'users',
            'form_templates',
            'form_fields',
            'form_field_options',
            'template_field_config',
            'registrations',
            'upload_history',
            'user_activity_logs'
        ];

        for (const table of tables) {
            await checkTable(table);
        }

        console.log('\n--- Verifying Key Optimizations ---');

        // Check for JSON support in registrations
        await checkColumn('registrations', 'custom_fields');

        // Check for new 'role' enum in users (by checking definition)
        const [userCols] = await connection.query("SHOW COLUMNS FROM users WHERE Field = 'role'");
        if (userCols.length > 0 && userCols[0].Type.includes('superadmin')) {
            console.log("✅ User 'role' column includes 'superadmin'.");
        } else {
            console.log("⚠️ User 'role' column might be outdated (missing 'superadmin'?). Type: " + (userCols[0]?.Type || 'N/A'));
        }

    } catch (error) {
        console.error('Verification failed:', error);
    } finally {
        if (connection) connection.release();
        // Force exit
        process.exit(0);
    }
};

verifySchema();
