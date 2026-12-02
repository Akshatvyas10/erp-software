import rateLimit, { MemoryStore } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import redisClient, { getRedisStatus } from '../config/redis.js';

/**
 * Dynamic hybrid rate-limit store:
 * Uses distributed RedisStore whenever Redis is connected, and safely falls back
 * to MemoryStore while disconnected (fixing module-load-time Redis race condition).
 */
class HybridRateLimitStore {
    constructor(prefix) {
        this.prefix = prefix;
        this.memoryStore = new MemoryStore();
        this.redisStore = process.env.REDIS_URL
            ? new RedisStore({
                sendCommand: (...args) => redisClient.call(...args),
                prefix: `rl:${prefix}:`,
            })
            : null;
        this.redisInitialized = false;
    }

    init(options) {
        this.memoryStore.init(options);
        if (this.redisStore) {
            this.redisStore.init(options);
            this.redisInitialized = true;
        }
    }

    async increment(key) {
        if (this.redisStore && this.redisInitialized && getRedisStatus()) {
            try {
                return await this.redisStore.increment(key);
            } catch {
                return this.memoryStore.increment(key);
            }
        }
        return this.memoryStore.increment(key);
    }

    async decrement(key) {
        if (this.redisStore && this.redisInitialized && getRedisStatus()) {
            try {
                return await this.redisStore.decrement(key);
            } catch {
                return this.memoryStore.decrement(key);
            }
        }
        return this.memoryStore.decrement(key);
    }

    async resetKey(key) {
        if (this.redisStore && this.redisInitialized && getRedisStatus()) {
            try {
                return await this.redisStore.resetKey(key);
            } catch {
                return this.memoryStore.resetKey(key);
            }
        }
        return this.memoryStore.resetKey(key);
    }
}

/** Strict limiter for auth endpoints */
export const authLimiter = rateLimit({
    store: new HybridRateLimitStore('auth'),
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    message: { success: false, message: 'Too many requests, please try again later.' },
    skipSuccessfulRequests: true,
});

/** General API limiter */
export const apiLimiter = rateLimit({
    store: new HybridRateLimitStore('api'),
    windowMs: 60 * 1000, // 1 minute
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    message: { success: false, message: 'Too many requests, please slow down.' },
});

/** Biometric device ingestion limiter (high frequency bursts allowed for multi-user punch clocks) */
export const biometricLimiter = rateLimit({
    store: new HybridRateLimitStore('biometric'),
    windowMs: 60 * 1000, // 1 minute
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    message: { success: false, message: 'Device punch rate limit exceeded.' },
});
