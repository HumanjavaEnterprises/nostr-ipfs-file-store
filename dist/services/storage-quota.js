import { createClient } from '@supabase/supabase-js';
import { logger } from '../utils/logger.js';
export class StorageQuotaService {
    static instance;
    supabase;
    constructor() {
        this.supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
    }
    static getInstance() {
        if (!StorageQuotaService.instance) {
            StorageQuotaService.instance = new StorageQuotaService();
        }
        return StorageQuotaService.instance;
    }
    async getQuota(npub) {
        try {
            const { data, error } = await this.supabase
                .from('storage_quotas')
                .select('*')
                .eq('npub', npub)
                .single();
            if (error)
                throw error;
            if (!data) {
                // Create default free tier quota
                const defaultQuota = {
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
            return data;
        }
        catch (error) {
            logger.error('Error getting storage quota:', error);
            throw error;
        }
    }
    async updateUsage(npub, bytesAdded) {
        try {
            const quota = await this.getQuota(npub);
            if (quota.usedBytes + bytesAdded > quota.totalBytes) {
                throw new Error('Storage quota exceeded');
            }
            await this.supabase
                .from('storage_quotas')
                .update({ usedBytes: quota.usedBytes + bytesAdded })
                .eq('npub', npub);
        }
        catch (error) {
            logger.error('Error updating storage usage:', error);
            throw error;
        }
    }
    async upgradeToPremium(npub) {
        try {
            await this.supabase
                .from('storage_quotas')
                .update({
                tier: 'premium',
                totalBytes: 5 * 1024 * 1024 * 1024 // 5GB premium tier
            })
                .eq('npub', npub);
        }
        catch (error) {
            logger.error('Error upgrading to premium:', error);
            throw error;
        }
    }
}
//# sourceMappingURL=storage-quota.js.map