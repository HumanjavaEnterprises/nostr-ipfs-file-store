import { getPublicKeySync as getPublicKey, nip19 } from 'nostr-crypto-utils';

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

const convertFromNostrFormat = (key) => {
  try {
    if (key.startsWith('nsec')) {
      const { data: privateKey } = nip19.decode(key);
      return { type: 'private', hex: privateKey };
    } else if (key.startsWith('npub')) {
      const { data: publicKey } = nip19.decode(key);
      return { type: 'public', hex: publicKey };
    } else {
      // Assume it's already hex if not npub/nsec
      return { type: 'unknown', hex: key };
    }
  } catch (error) {
    console.error('Error decoding Nostr format:', error.message);
    process.exit(1);
  }
};

// Main execution
const main = async () => {
  const args = process.argv.slice(2);
  const [keyInput, environment = 'development'] = args;

  if (!keyInput) {
    console.error('Usage: node convert-keys.js <private_key/nsec> [environment]');
    console.error('Examples:');
    console.error('  node convert-keys.js nsec1... [environment]  # Convert from nsec');
    console.error('  node convert-keys.js hex... [environment]    # Convert from hex');
    process.exit(1);
  }

  try {
    // Convert input key if it's in Nostr format
    const { hex: privateKey } = convertFromNostrFormat(keyInput);
    
    // Generate all formats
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
