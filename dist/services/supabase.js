import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';
// Create Supabase client
const supabase = createClient(config.supabase.url, config.supabase.key, {
    auth: {
        persistSession: false
    }
});
export class SupabaseService {
    static instance;
    client = supabase;
    constructor() { }
    static getInstance() {
        if (!SupabaseService.instance) {
            SupabaseService.instance = new SupabaseService();
        }
        return SupabaseService.instance;
    }
    async upsertProfile(profile) {
        const { data, error } = await this.client
            .from('profiles')
            .upsert({
            pubkey: profile.pubkey,
            picture_url: profile.picture_url,
            banner_url: profile.banner_url,
            picture_ipfs: profile.picture_ipfs,
            banner_ipfs: profile.banner_ipfs,
            content: profile.content
        }, {
            onConflict: 'pubkey',
            ignoreDuplicates: false
        })
            .select()
            .single();
        if (error) {
            console.error('Error upserting profile:', error);
            throw error;
        }
        return data;
    }
    async getProfile(pubkey) {
        const { data, error } = await this.client
            .from('profiles')
            .select()
            .eq('pubkey', pubkey)
            .single();
        if (error) {
            if (error.code === 'PGRST116') {
                // Record not found
                return null;
            }
            console.error('Error fetching profile:', error);
            throw error;
        }
        return data;
    }
    async subscribeToProfileChanges(callback) {
        const subscription = this.client
            .channel('profile_changes')
            .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'profiles'
        }, callback)
            .subscribe();
        // Return unsubscribe function
        return () => {
            subscription.unsubscribe();
        };
    }
}
//# sourceMappingURL=supabase.js.map