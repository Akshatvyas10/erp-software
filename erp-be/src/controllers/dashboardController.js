'use strict';

import * as dashboardService from '../services/dashboard.service.js';
import { success } from '../utils/apiResponse.js';
import { getIsolationContext } from '../utils/tenantScope.js';

export const getStats = async (req, res, next) => {
    try {
        const { tenantId, academicYearId } = getIsolationContext(req);
        const stats = await dashboardService.getDashboardStats({ tenantId, academicYearId });
        return success(res, stats, 'Dashboard stats fetched successfully');
    } catch (err) {
        next(err);
    }
};

export default { getStats };

