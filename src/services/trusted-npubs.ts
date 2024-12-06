import fs from 'fs/promises';
import path from 'path';
import { logger } from '../utils/logger.js';

export class TrustedNpubsService {
  private static instance: TrustedNpubsService;
  private trustedNpubs: Set<string> = new Set();
  private readonly npubsPath: string;

  private constructor() {
    // Use absolute path for trusted_npubs.json
    this.npubsPath = path.resolve(process.cwd(), '.keys', 'trusted_npubs.json');
    this.loadTrustedNpubs();
  }

  static getInstance(): TrustedNpubsService {
    if (!TrustedNpubsService.instance) {
      TrustedNpubsService.instance = new TrustedNpubsService();
    }
    return TrustedNpubsService.instance;
  }

  private async loadTrustedNpubs(): Promise<void> {
    try {
      const data = await fs.readFile(this.npubsPath, 'utf-8');
      const npubs = JSON.parse(data);
      this.trustedNpubs = new Set(npubs);
      logger.info(`Loaded ${this.trustedNpubs.size} trusted npubs`);
    } catch (error) {
      logger.error('Error loading trusted npubs:', error);
      throw new Error('Failed to load trusted npubs');
    }
  }

  async isTrustedNpub(npub: string): Promise<boolean> {
    // Reload trusted npubs on each check to ensure we have the latest list
    await this.loadTrustedNpubs();
    return this.trustedNpubs.has(npub);
  }
}
