import { IPFSService } from '../services/ipfs.js';
export const healthCheck = async (req, res, next) => {
    if (req.path === '/health') {
        try {
            const ipfs = IPFSService.getInstance();
            const [stats, peers] = await Promise.all([
                ipfs.getStats(),
                ipfs.getPeerCount()
            ]);
            res.json({
                status: 'ok',
                timestamp: new Date().toISOString(),
                ipfs: {
                    status: 'connected',
                    stats,
                    peers
                }
            });
        }
        catch (error) {
            res.status(503).json({
                status: 'error',
                timestamp: new Date().toISOString(),
                message: 'Health check failed'
            });
        }
    }
    else {
        next();
    }
};
//# sourceMappingURL=health-check.js.map