import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

// Define the Profile table types
export interface ProfileRecord {
  id: string;
  pubkey: string;
  picture_url?: string;
  banner_url?: string;
  picture_ipfs?: string;
  banner_ipfs?: string;
  content: string;
  created_at: string;
  updated_at: string;
}

// Define the Key table types
export interface KeyRecord {
  id: string;
  pubkey: string;
  encrypted_key: string;
  key_type: string;
  created_at: string;
  updated_at: string;
}

// Create Supabase client
const supabase = createClient(
  config.supabase.url,
  config.supabase.key,
  {
    auth: {
      persistSession: false
    }
  }
);

export class SupabaseService {
  private static instance: SupabaseService;
  private client = supabase;

  private constructor() {}

  static getInstance(): SupabaseService {
    if (!SupabaseService.instance) {
      SupabaseService.instance = new SupabaseService();
    }
    return SupabaseService.instance;
  }

  async upsertProfile(profile: Omit<ProfileRecord, 'id' | 'created_at' | 'updated_at'>): Promise<ProfileRecord | null> {
    const { data, error } = await this.client
      .from('profiles')
      .upsert(
        {
          pubkey: profile.pubkey,
          picture_url: profile.picture_url,
          banner_url: profile.banner_url,
          picture_ipfs: profile.picture_ipfs,
          banner_ipfs: profile.banner_ipfs,
          content: profile.content
        },
        {
          onConflict: 'pubkey',
          ignoreDuplicates: false
        }
      )
      .select()
      .single();

    if (error) {
      console.error('Error upserting profile:', error);
      throw error;
    }

    return data;
  }

  async getProfile(pubkey: string): Promise<ProfileRecord | null> {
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

  async subscribeToProfileChanges(callback: (payload: any) => void): Promise<() => void> {
    const subscription = this.client
      .channel('profile_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles'
        },
        callback
      )
      .subscribe();

    // Return unsubscribe function
    return () => {
      subscription.unsubscribe();
    };
  }

  async upsertKey(key: Omit<KeyRecord, 'id' | 'created_at' | 'updated_at'>): Promise<KeyRecord | null> {
    const { data, error } = await this.client
      .from('keys')
      .upsert(
        {
          pubkey: key.pubkey,
          encrypted_key: key.encrypted_key,
          key_type: key.key_type
        },
        { onConflict: 'pubkey,key_type' }
      )
      .select()
      .single();

    if (error) {
      console.error('Error upserting key:', error);
      return null;
    }

    return data;
  }

  async getKey(pubkey: string, keyType: string): Promise<KeyRecord | null> {
    const { data, error } = await this.client
      .from('keys')
      .select('*')
      .eq('pubkey', pubkey)
      .eq('key_type', keyType)
      .single();

    if (error) {
      console.error('Error getting key:', error);
      return null;
    }

    return data;
  }

  async deleteKey(pubkey: string, keyType: string): Promise<boolean> {
    const { error } = await this.client
      .from('keys')
      .delete()
      .eq('pubkey', pubkey)
      .eq('key_type', keyType);

    if (error) {
      console.error('Error deleting key:', error);
      return false;
    }

    return true;
  }

  async listKeys(pubkey: string): Promise<KeyRecord[]> {
    const { data, error } = await this.client
      .from('keys')
      .select('*')
      .eq('pubkey', pubkey);

    if (error) {
      console.error('Error listing keys:', error);
      return [];
    }

    return data || [];
  }
}
