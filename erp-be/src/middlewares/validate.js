import { validationResult } from 'express-validator';
import { error } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';

/**
 * Runs after express-validator chains and short-circuits on failure.
 */
const validate = (req, res, next) => {
    const result = validationResult(req);
    if (!result.isEmpty()) {
        logger.warn('Validation failed', { path: req.originalUrl, errors: result.array() });
        return error(res, 'Validation failed', 422, result.array());
    }
    next();
};

export default validate;
