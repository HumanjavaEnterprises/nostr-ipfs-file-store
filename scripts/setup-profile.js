import { getPublicKeySync as getPublicKey } from 'nostr-crypto-utils';
import fs from 'fs';
import path from 'path';

const KEYS_DIR = path.join(process.cwd(), '.keys');
const PROFILE_PATH = path.join(KEYS_DIR, 'nostr_profile.json');

// Create .keys directory if it doesn't exist
if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true });
}

// Create or read the profile
let profile;
if (fs.existsSync(PROFILE_PATH)) {
    profile = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf-8'));
} else {
    // Create default profile if none exists
    profile = {
        private_key: "a95d8e19953914ed2f321ed43882068d10d857e58c9fc835b6462fe4ae0c9d42",
        public_key: "",
        description: "Development profile for nostr-ipfs-file-store",
        created_at: new Date().toISOString().split('T')[0],
        environment: "development",
        metadata: {
            name: "MaiQR IPFS Service",
            about: "IPFS file storage service for MaiQR platform",
            picture: "",
            nip05: "ipfs@maiqr.app",
            lud16: "",
            website: "https://maiqr.app"
        }
    };
}

// Generate public key if not present
if (!profile.public_key) {
    profile.public_key = getPublicKey(profile.private_key);
    console.log('Generated public key:', profile.public_key);
}

// Save updated profile
fs.writeFileSync(PROFILE_PATH, JSON.stringify(profile, null, 2));
console.log('Profile updated successfully!');
