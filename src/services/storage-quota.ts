import { createClient } from '@supabase/supabase-js';
import { logger } from '../utils/logger.js';

export interface StorageQuota {
  npub: string;
  usedBytes: number;
  totalBytes: number;
  tier: 'free' | 'premium';
}

export class StorageQuotaService {
  private static instance: StorageQuotaService;
  private supabase;

  private constructor() {
    this.supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_KEY!
    );
  }

  static getInstance(): StorageQuotaService {
    if (!StorageQuotaService.instance) {
      StorageQuotaService.instance = new StorageQuotaService();
    }
    return StorageQuotaService.instance;
  }

  async getQuota(npub: string): Promise<StorageQuota> {
    try {
      const { data, error } = await this.supabase
        .from('storage_quotas')
        .select('*')
        .eq('npub', npub)
        .single();

      if (error) throw error;

      if (!data) {
        // Create default free tier quota
        const defaultQuota: StorageQuota = {
          npub,
          usedBytes: 0,
          totalBytes: 100 * 1024 * 1024, // 100MB free tier
          tier: 'free'
        };

        await this.supabase
          .from('storage_quotas')
          .insert(defaultQuota);

        return defaultQuota;
      }

      return data as StorageQuota;
    } catch (error) {
      logger.error('Error getting storage quota:', error);
      throw error;
    }
  }

  async updateUsage(npub: string, bytesAdded: number): Promise<void> {
    try {
      const quota = await this.getQuota(npub);
      
      if (quota.usedBytes + bytesAdded > quota.totalBytes) {
        throw new Error('Storage quota exceeded');
      }

      await this.supabase
        .from('storage_quotas')
        .update({ usedBytes: quota.usedBytes + bytesAdded })
        .eq('npub', npub);
    } catch (error) {
      logger.error('Error updating storage usage:', error);
      throw error;
    }
  }

  async upgradeToPremium(npub: string): Promise<void> {
    try {
      await this.supabase
        .from('storage_quotas')
        .update({
          tier: 'premium',
          totalBytes: 5 * 1024 * 1024 * 1024 // 5GB premium tier
        })
        .eq('npub', npub);
    } catch (error) {
      logger.error('Error upgrading to premium:', error);
      throw error;
    }
  }
}
