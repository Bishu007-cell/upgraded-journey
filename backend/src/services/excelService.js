import xlsx from 'xlsx';
import { AppError } from '../middleware/errorHandler.js';
import logger from '../utils/logger.js';

export class ExcelService {
    static parseExcelFile(filePath) {
        try {
            // Read the Excel file
            const workbook = xlsx.readFile(filePath);

            // Get the first sheet
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];

            // Convert to JSON
            const data = xlsx.utils.sheet_to_json(worksheet);

            logger.info(`Parsed Excel file: ${filePath}, rows: ${data.length}`);

            return data;
        } catch (error) {
            logger.error('Error parsing Excel file:', error);
            throw new AppError('Failed to parse Excel file', 400);
        }
    }

    static validateExcelData(data) {
        const requiredColumns = [
            'Full Name',
            'Email',
            'Phone',
            'Sex',
            'Education Level',
            'Education Place',
            'Age',
            'Year of Service',
        ];

        if (!data || data.length === 0) {
            throw new AppError('Excel file is empty', 400);
        }

        // Check if all required columns exist in the first row
        const firstRow = data[0];
        const missingColumns = requiredColumns.filter(col => !(col in firstRow));

        if (missingColumns.length > 0) {
            throw new AppError(
                `Missing required columns: ${missingColumns.join(', ')}`,
                400
            );
        }

        return true;
    }

    static transformExcelData(data) {
        return data.map(row => ({
            fullName: row['Full Name']?.toString().trim() || '',
            email: row['Email']?.toString().trim() || '',
            phoneNumber: row['Phone']?.toString().trim() || '',
            sex: row['Sex']?.toString().toLowerCase().trim() || '',
            educationLevel: row['Education Level']?.toString().toLowerCase().trim() || '',
            educationPlace: row['Education Place']?.toString().trim() || '',
            age: parseInt(row['Age']) || 0,
            yearOfService: parseInt(row['Year of Service']) || 0,
        }));
    }

    static generateTemplate() {
        const templateData = [
            {
                'Full Name': 'John Doe',
                'Email': 'john.doe@example.com',
                'Phone': '+1234567890',
                'Sex': 'male',
                'Education Level': 'degree',
                'Education Place': 'University of Example',
                'Age': 30,
                'Year of Service': 5,
            },
            {
                'Full Name': 'Jane Smith',
                'Email': 'jane.smith@example.com',
                'Phone': '+0987654321',
                'Sex': 'female',
                'Education Level': 'masters',
                'Education Place': 'Example Institute',
                'Age': 28,
                'Year of Service': 3,
            },
        ];

        const worksheet = xlsx.utils.json_to_sheet(templateData);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Template');

        return workbook;
    }

    static generateExport(data, columns = []) {
        const rows = Array.isArray(data) ? data : [];
        const safeColumns = (Array.isArray(columns) ? columns : [])
            .filter((c) => c && typeof c === 'object' && c.key)
            .map((c) => ({ key: c.key, label: c.label || c.key }));

        const exportData = rows.map((item) => {
            const outputRow = {};
            safeColumns.forEach((col) => {
                const value = item?.[col.key];
                outputRow[col.label] = value === null || value === undefined || value === '' ? '-' : value;
            });
            return outputRow;
        });

        const worksheet = xlsx.utils.json_to_sheet(exportData);
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Registrations');

        return workbook;
    }
}

export default ExcelService;
