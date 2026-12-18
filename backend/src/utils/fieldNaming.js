/**
 * Field Naming Convention Helper
 * 
 * This module provides utilities to handle the naming convention differences
 * between the database (snake_case) and frontend (camelCase).
 * 
 * IMPORTANT: All custom fields should be stored in camelCase in the custom_fields JSON.
 * This eliminates the need for conversion and reduces bugs.
 */

/**
 * Convert snake_case to camelCase
 */
export const snakeToCamel = (str) => {
    if (!str) return str;
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
};

/**
 * Convert camelCase to snake_case
 */
export const camelToSnake = (str) => {
    if (!str) return str;
    return str.replace(/([A-Z])/g, '_$1').toLowerCase();
};

/**
 * Convert all keys in an object from snake_case to camelCase
 */
export const keysToCamel = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(keysToCamel);

    return Object.keys(obj).reduce((result, key) => {
        const camelKey = snakeToCamel(key);
        const value = obj[key];
        result[camelKey] = typeof value === 'object' ? keysToCamel(value) : value;
        return result;
    }, {});
};

/**
 * Convert all keys in an object from camelCase to snake_case
 */
export const keysToSnake = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(keysToSnake);

    return Object.keys(obj).reduce((result, key) => {
        const snakeKey = camelToSnake(key);
        const value = obj[key];
        result[snakeKey] = typeof value === 'object' ? keysToSnake(value) : value;
        return result;
    }, {});
};

/**
 * Base fields that have dedicated database columns
 * These are the only fields that should be converted to snake_case for SQL
 */
export const BASE_FIELDS = [
    'id',
    'fullName',
    'email',
    'phoneNumber',
    'sex',
    'age',
    'educationLevel',
    'educationPlace',
    'sector',
    'yearOfService',
    'templateId',
    'createdBy',
    'createdAt',
    'updatedAt',
];

/**
 * Map of camelCase to snake_case for base fields
 */
export const BASE_FIELD_MAP = {
    id: 'id',
    fullName: 'full_name',
    email: 'email',
    phoneNumber: 'phone_number',
    sex: 'sex',
    age: 'age',
    educationLevel: 'education_level',
    educationPlace: 'education_place',
    sector: 'sector',
    yearOfService: 'year_of_service',
    templateId: 'template_id',
    createdBy: 'created_by',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
};

/**
 * Separate base fields from custom fields
 * Base fields map to dedicated columns, custom fields go to custom_fields JSON
 * 
 * IMPORTANT: Custom fields should already be in camelCase!
 */
export const separateFields = (data) => {
    const baseFields = {};
    const customFields = {};

    Object.keys(data).forEach(key => {
        if (BASE_FIELDS.includes(key)) {
            // This is a base field - convert to snake_case for SQL
            const snakeKey = BASE_FIELD_MAP[key] || camelToSnake(key);
            baseFields[snakeKey] = data[key];
        } else {
            // This is a custom field - keep in camelCase for JSON storage
            customFields[key] = data[key];
        }
    });

    return { baseFields, customFields };
};

/**
 * Merge database row with custom_fields JSON into a single camelCase object
 */
export const mergeRegistrationData = (dbRow) => {
    if (!dbRow) return null;

    // Parse custom_fields JSON
    let customFields = {};
    if (dbRow.custom_fields) {
        try {
            customFields = typeof dbRow.custom_fields === 'string'
                ? JSON.parse(dbRow.custom_fields)
                : dbRow.custom_fields;
        } catch (error) {
            console.error('Error parsing custom_fields:', error);
        }
    }

    // Map base fields to camelCase
    const result = {
        id: dbRow.id,
        fullName: dbRow.full_name,
        email: dbRow.email,
        phoneNumber: dbRow.phone_number,
        sex: dbRow.sex,
        age: dbRow.age,
        educationLevel: dbRow.education_level,
        educationPlace: dbRow.education_place,
        sector: dbRow.sector,
        yearOfService: dbRow.year_of_service,
        templateId: dbRow.template_id,
        templateName: dbRow.template_name,
        createdBy: dbRow.created_by,
        createdAt: dbRow.created_at,
        updatedAt: dbRow.updated_at,
    };

    // Merge custom fields (should already be in camelCase)
    // Custom fields override base fields if they exist
    return { ...result, ...customFields };
};
