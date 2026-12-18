import { Registration } from '../models/Registration.js';
import { AppError } from '../middleware/errorHandler.js';

export const getStatistics = async (req, res, next) => {
    try {
        const stats = await Registration.getStatistics(req.query);

        res.status(200).json({
            success: true,
            data: stats,
        });
    } catch (error) {
        next(error);
    }
};
