import { Queue, Worker } from 'bullmq';
import logger from '../utils/logger.js';
import { getRedisStatus } from '../config/redis.js';

export const SMS_QUEUE_NAME = 'sms-dispatch-queue';

const getRedisConnection = () => {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    return {
        url: redisUrl,
        maxRetriesPerRequest: null,
    };
};

let smsQueue = null;
let activeWorker = null;

export const getSmsQueue = () => {
    if (smsQueue) return smsQueue;

    try {
        smsQueue = new Queue(SMS_QUEUE_NAME, {
            connection: getRedisConnection(),
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 2000,
                },
                removeOnComplete: {
                    count: 1000,
                    age: 24 * 3600,
                },
                removeOnFail: {
                    count: 5000,
                    age: 7 * 24 * 3600,
                },
            },
        });

        smsQueue.on('error', (err) => {
            logger.warn(`[SMSQueue] Queue connection warning: ${err.message}`);
        });

        return smsQueue;
    } catch (err) {
        logger.error(`[SMSQueue] Failed to initialize BullMQ Queue: ${err.message}`);
        return null;
    }
};

/**
 * Enqueues an SMS job into BullMQ when Redis is ready; returns false if unavailable
 * so callers can fall back to direct dispatch without failing.
 */
export const enqueueSmsJob = async (jobName, payload, options = {}) => {
    if (!getRedisStatus()) {
        return false;
    }

    const queue = getSmsQueue();
    if (!queue) {
        return false;
    }

    try {
        await queue.add(jobName, payload, options);
        return true;
    } catch (err) {
        logger.warn(`[SMSQueue] Enqueue failed (${jobName}), falling back to direct: ${err.message}`);
        return false;
    }
};

export const initSmsWorker = (processorFn) => {
    if (activeWorker) return activeWorker;

    try {
        activeWorker = new Worker(
            SMS_QUEUE_NAME,
            async (job) => {
                await processorFn(job.data, job.name);
            },
            {
                connection: getRedisConnection(),
                concurrency: 5,
            }
        );

        activeWorker.on('failed', (job, err) => {
            logger.error(`[SMSWorker] Job ${job?.id} (${job?.name}) failed: ${err.message}`);
        });

        return activeWorker;
    } catch (err) {
        logger.error(`[SMSWorker] Failed to initialize worker: ${err.message}`);
        return null;
    }
};
