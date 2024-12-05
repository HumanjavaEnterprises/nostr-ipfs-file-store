import { IPFSService } from './ipfs.js';
import { logger } from './logger.js';

interface ExpirationConfig {
    enabled: boolean;
    expirationDays: number;
    cleanupIntervalHours: number;
    keepPinnedFiles: boolean;
}

export class ExpirationService {
    private static instance: ExpirationService;
    private ipfsService: IPFSService | null = null;
    private cleanupInterval: NodeJS.Timeout | null = null;
    private config: ExpirationConfig;

    private constructor() {
        this.config = {
            enabled: process.env.ENABLE_FILE_EXPIRATION === 'true',
            expirationDays: parseInt(process.env.FILE_EXPIRATION_DAYS || '90'),
            cleanupIntervalHours: parseInt(process.env.CLEANUP_INTERVAL_HOURS || '24'),
            keepPinnedFiles: process.env.KEEP_PINNED_FILES === 'true'
        };
    }

    public static getInstance(): ExpirationService {
        if (!ExpirationService.instance) {
            ExpirationService.instance = new ExpirationService();
        }
        return ExpirationService.instance;
    }

    public async initialize(): Promise<void> {
        if (!this.config.enabled) {
            logger.info('File expiration is disabled');
            return;
        }

        try {
            this.ipfsService = await IPFSService.getInstance();
            await this.startCleanupSchedule();
            logger.info('Expiration service initialized successfully');
        } catch (error) {
            logger.error('Failed to initialize expiration service:', error);
            throw error;
        }
    }

    private async startCleanupSchedule(): Promise<void> {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }

        // Run cleanup immediately
        await this.cleanupExpiredFiles();

        // Schedule regular cleanup
        const intervalMs = this.config.cleanupIntervalHours * 60 * 60 * 1000;
        this.cleanupInterval = setInterval(() => {
            this.cleanupExpiredFiles().catch(error => {
                logger.error('Error during scheduled cleanup:', error);
            });
        }, intervalMs);

        logger.info(`Cleanup scheduled every ${this.config.cleanupIntervalHours} hours`);
    }

    private async cleanupExpiredFiles(): Promise<void> {
        if (!this.ipfsService) return;

        try {
            const pins = await this.ipfsService.listPins();
            const expirationDate = new Date();
            expirationDate.setDate(expirationDate.getDate() - this.config.expirationDays);

            for (const pin of pins) {
                try {
                    // Skip if we should keep pinned files and this file is pinned by others
                    if (this.config.keepPinnedFiles) {
                        const pinInfo = await this.ipfsService.getPinInfo(pin.cid.toString());
                        if (pinInfo.peerCount > 1) {
                            logger.debug(`Skipping ${pin.cid}: pinned by ${pinInfo.peerCount} peers`);
                            continue;
                        }
                    }

                    // Check if file is older than expiration date
                    const stat = await this.ipfsService.getFileStat(pin.cid.toString());
                    if (new Date(stat.mtime) < expirationDate) {
                        await this.ipfsService.unpinFile(pin.cid.toString());
                        logger.info(`Unpinned expired file: ${pin.cid}`);
                    }
                } catch (error) {
                    logger.error(`Error processing pin ${pin.cid}:`, error);
                }
            }

            logger.info('Cleanup completed successfully');
        } catch (error) {
            logger.error('Error during cleanup:', error);
            throw error;
        }
    }

    public stop(): void {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = null;
        }
    }
}
