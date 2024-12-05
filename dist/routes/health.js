import { Router } from 'express';
import { healthService } from '../services/health.service.js';
import { logger } from '../services/logger.js';
const router = Router();
router.get('/health', async (req, res) => {
    try {
        const health = await healthService.getStatus();
        // Set appropriate status code based on health status
        const statusCode = health.status === 'healthy' ? 200 :
            health.status === 'degraded' ? 429 : 503;
        res.status(statusCode).json(health);
    }
    catch (error) {
        logger.error('Health check endpoint failed', { error });
        res.status(500).json({
            status: 'unhealthy',
            timestamp: new Date().toISOString(),
            error: 'Health check failed'
        });
    }
});
router.get('/health/live', (req, res) => {
    // Simple liveness probe
    res.status(200).json({
        status: 'alive',
        timestamp: new Date().toISOString()
    });
});
router.get('/health/ready', async (req, res) => {
    try {
        const health = await healthService.getStatus();
        const isReady = health.status !== 'unhealthy' &&
            health.services.ipfs.connected &&
            health.services.redis.connected;
        res.status(isReady ? 200 : 503).json({
            status: isReady ? 'ready' : 'not ready',
            timestamp: new Date().toISOString(),
            checks: {
                ipfs: health.services.ipfs.connected,
                redis: health.services.redis.connected
            }
        });
    }
    catch (error) {
        logger.error('Readiness check failed', { error });
        res.status(503).json({
            status: 'not ready',
            timestamp: new Date().toISOString(),
            error: 'Readiness check failed'
        });
    }
});
export default router;
//# sourceMappingURL=health.js.map