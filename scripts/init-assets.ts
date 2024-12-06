import { DefaultAssetsService } from '../src/services/default-assets.js';
import { logger } from '../src/utils/logger.js';

async function initializeAssets() {
  try {
    logger.info('Initializing default assets...');
    const defaultAssets = await DefaultAssetsService.getInstance();
    const avatarUrl = await defaultAssets.uploadDefaultAvatarToIPFS();
    
    if (avatarUrl) {
      logger.info(`Default avatar successfully initialized at: ${avatarUrl}`);
    } else {
      logger.error('Failed to initialize default avatar');
      process.exit(1);
    }
  } catch (error) {
    logger.error('Error initializing assets:', error);
    process.exit(1);
  }
}

// Run if this is the main module
if (import.meta.url === new URL(import.meta.url).href) {
  initializeAssets().catch((error) => {
    logger.error('Unhandled error during asset initialization:', error);
    process.exit(1);
  });
}

export { initializeAssets };
