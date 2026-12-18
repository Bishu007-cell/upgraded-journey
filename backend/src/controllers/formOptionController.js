import { FormOption } from '../models/FormOption.js';
import { AppError } from '../middleware/errorHandler.js';

export const getOptions = async (req, res, next) => {
    try {
        const { fieldName } = req.params;
        const options = await FormOption.getByFieldName(fieldName);

        res.status(200).json({
            success: true,
            data: options,
        });
    } catch (error) {
        next(error);
    }
};

export const getAllOptions = async (req, res, next) => {
    try {
        const options = await FormOption.getAll();

        res.status(200).json({
            success: true,
            data: options,
        });
    } catch (error) {
        next(error);
    }
};

export const createOption = async (req, res, next) => {
    try {
        const { fieldName, optionValue, displayOrder } = req.body;

        if (!fieldName || !optionValue) {
            throw new AppError('Field name and option value are required', 400);
        }

        const id = await FormOption.create(fieldName, optionValue, displayOrder || 0);

        res.status(201).json({
            success: true,
            message: 'Option created successfully',
            data: { id, fieldName, optionValue },
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            next(new AppError('This option already exists', 409));
        } else {
            next(error);
        }
    }
};

export const updateOption = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updated = await FormOption.update(id, req.body);

        if (!updated) {
            throw new AppError('Option not found', 404);
        }

        res.status(200).json({
            success: true,
            message: 'Option updated successfully',
        });
    } catch (error) {
        next(error);
    }
};

export const deleteOption = async (req, res, next) => {
    try {
        const { id } = req.params;
        const deleted = await FormOption.delete(id);

        if (!deleted) {
            throw new AppError('Option not found', 404);
        }

        res.status(200).json({
            success: true,
            message: 'Option deleted successfully',
        });
    } catch (error) {
        next(error);
    }
};
