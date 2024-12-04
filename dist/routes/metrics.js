import { Router } from 'express';
import { metricsService } from '../services/metrics.js';
export const metricsRoutes = Router();
// Serve metrics page
metricsRoutes.get('/', (req, res) => {
    res.sendFile('metrics.html', { root: './src/public' });
});
// API endpoint for metrics data
metricsRoutes.get('/api', async (req, res) => {
    try {
        const currentMetrics = await metricsService.collectMetrics();
        const history = metricsService.getMetricsHistory();
        res.json({
            ...currentMetrics,
            history
        });
    }
    catch (error) {
        console.error('Error fetching metrics:', error);
        res.status(500).json({ error: 'Failed to fetch metrics' });
    }
});
//# sourceMappingURL=metrics.js.map