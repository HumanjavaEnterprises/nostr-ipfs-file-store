import { getPublicKey, nip19 } from 'nostr-tools';

const createProfile = (privateKey, publicKey, npub, nsec, environment = 'development') => {
  const isProduction = environment === 'production';
  
  return {
    // Only include keys in development profile
    ...(isProduction ? {} : {
      private_key: privateKey,
      public_key: publicKey,
      npub,
      nsec,
    }),
    description: `${environment} profile for nostr-ipfs-file-store`,
    created_at: new Date().toISOString().split('T')[0],
    environment,
    key_storage: isProduction ? 'supabase' : 'local',
    metadata: {
      name: "MaiQR IPFS Service",
      about: "IPFS file storage service for MaiQR platform",
      picture: "",
      nip05: "ipfs@maiqr.app",
      lud16: "",
      website: "https://maiqr.app"
    }
  };
};

// Main execution
const main = async () => {
  const args = process.argv.slice(2);
  const [privateKey, environment = 'development'] = args;

  if (!privateKey) {
    console.error('Usage: node convert-keys.js <private_key> [environment]');
    process.exit(1);
  }

  try {
    const pubkey = getPublicKey(privateKey);
    const npub = nip19.npubEncode(pubkey);
    const nsec = nip19.nsecEncode(privateKey);

    // For shell script compatibility, always return both the keys and profile
    const result = {
      privateKey,
      publicKey: pubkey,
      npub,
      nsec,
      profile: createProfile(privateKey, pubkey, npub, nsec, environment)
    };

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('Error converting keys:', error.message);
    process.exit(1);
  }
};

main().catch(console.error);
