import { initSmsWorker } from './sms.queue.js';
import { sendSmsDirect } from '../services/sms.service.js';
import { executeNotificationJob } from '../services/notificationScheduler.service.js';

export const startSmsWorker = () =>
    initSmsWorker(async (payload, jobName) => {
        if (jobName === 'SCHEDULED_NOTIFICATION' && payload?.jobId) {
            return executeNotificationJob(payload.jobId);
        }
        return sendSmsDirect(payload);
    });

export default startSmsWorker;
