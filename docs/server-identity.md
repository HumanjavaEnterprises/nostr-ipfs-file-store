# Server Identity Setup

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


This document outlines how the server's identity is configured and managed, including key generation, default assets, and configuration settings.

## Directory Structure

```
/scripts
  generate-keys.sh     # Key generation script
  convert-keys.js      # Key format conversion utility
  nostr-seed.js        # Seed phrase conversion utility
/.keys                 # Development key storage (not in production)
  nostr_profile.json   # Server's Nostr profile and keys (dev only)
/config
  /assets
    default-avatar.png # Default profile image for users
```

## Key Generation

### Development Mode
```bash
# Generate development keys
./scripts/generate-keys.sh --env development

# Keys are stored in .keys/nostr_profile.json with format:
{
  "private_key": "hex_private_key",
  "public_key": "hex_public_key",
  "npub": "npub1...",
  "nsec": "nsec1...",
  "description": "development profile for nostr-ipfs-file-store",
  "environment": "development",
  "key_storage": "local",
  "metadata": {
    "name": "MaiQR IPFS Service",
    "about": "IPFS file storage service for MaiQR platform",
    "picture": "ipfs://...",  # If IPFS is available
    "nip05": "ipfs@maiqr.app",
    "website": "https://maiqr.app"
  }
}
```

### Production Mode
```bash
# First, configure Supabase in .env
SUPABASE_URL=your-project-url
SUPABASE_KEY=your-anon-key

# Generate production keys
./scripts/generate-keys.sh --env production

# Keys are displayed once and must be stored securely
# Optional: Convert to seed phrase for backup
# Copy hex format keys to .env.production
```

## Key Formats

The service uses multiple key formats for different purposes:

1. **Hex Format** (Internal)
   - 64-character hexadecimal strings
   - Used in `.env` files and internal processing
   - Example private key: `5ae8f73d...`
   - Example public key: `7f9e8d2c...`

2. **Nostr Format** (External)
   - Human-readable encoded strings
   - Used for sharing and documentation
   - Private key format: `nsec1...`
   - Public key format: `npub1...`

3. **Seed Phrase** (Backup)
   - 24-word mnemonic phrase
   - Easier to write down and verify
   - Used for secure offline storage
   - Example: `word1 word2 ... word24`

## Key Format Conversion

### Converting Between Formats

```bash
# Convert nsec to seed phrase
node scripts/nostr-seed.js --to-seed nsec1...

# Convert seed phrase to nsec
node scripts/nostr-seed.js --to-nsec "word1 word2 ... word24"
```

## Key Storage Recommendations

### Development
- Keys stored in `.keys/nostr_profile.json`
- Includes all formats
- Suitable for local development only

### Production
- Keys never stored in files (except `.env`)
- Manual key management required
- Use a password manager for backup
- Consider using seed phrase for offline storage

### Seed Phrase Benefits
- Easier to write down by hand
- Less prone to transcription errors
- Familiar format (like crypto wallets)
- Can be split for secure storage
- Recommended for long-term deployments

## Default Assets

### Default Avatar
The server maintains a default avatar image that's used when users haven't set their own profile picture.

#### Development Mode
In development mode, the default avatar follows this process:
1. The image is stored locally in `/config/assets/default-avatar.png`
2. The local file is used until the IPFS node is running
3. Once `startup.sh` is executed and IPFS is available, the image can be uploaded to IPFS
4. The service automatically switches to using the IPFS URL once uploaded

#### Production Mode
In production:
1. The default avatar is automatically uploaded to IPFS during server startup
2. The IPFS CID is stored and used for all default avatar references
3. If IPFS upload fails, the system falls back to the local file

### Implementation Details

The `DefaultAssetsService` manages all server identity assets:

```typescript
// Get the service instance
const defaultAssetsService = DefaultAssetsService.getInstance();

// Get the appropriate avatar URL based on environment
const avatarUrl = await defaultAssetsService.getDefaultAvatarSource();
```

## Environment Configuration

The following environment variables affect server identity:

```env
# Basic Configuration
NODE_ENV=development     # Controls development/production behavior
SERVICE_NAME=            # Server name displayed in logs and metadata

# Key Management (Production)
KEY_MANAGEMENT_MODE=production  # Use Supabase for key storage
SUPABASE_URL=           # Supabase project URL
SUPABASE_KEY=           # Supabase anon key

# Nostr Keys (Set after generation)
NOSTR_PRIVATE_KEY=      # Server's private key (hex)
NOSTR_PUBLIC_KEY=       # Server's public key (hex)
```

## Server Initialization Process

1. Environment Detection
   - Check `NODE_ENV` and `KEY_MANAGEMENT_MODE`
   - Load appropriate configuration

2. Key Management
   - Development: Load from `.keys/nostr_profile.json`
   - Production: Retrieve from Supabase or environment variables

3. Asset Preparation
   - Upload default avatar to IPFS if needed
   - Update profile picture CID

4. Service Start
   - Initialize with loaded identity
   - Begin accepting requests

## Troubleshooting

### Common Issues

1. **Missing Default Avatar**
   ```bash
   # Check if the default avatar exists
   ls -l config/assets/default-avatar.png
   
   # Regenerate if missing
   ./scripts/generate-keys.sh --env development
   ```

2. **IPFS Upload Failures**
   - Check IPFS node connection
   - Verify IPFS configuration in `.env`
   - Check logs for specific error messages

### Health Checks

To verify server identity setup:

1. Check IPFS connection:
   ```typescript
   const ipfsService = new IPFSService();
   const isConnected = await ipfsService.isConnected();
   ```

2. Verify default avatar:
   ```typescript
   const defaultAssetsService = DefaultAssetsService.getInstance();
   const avatarCID = defaultAssetsService.getDefaultAvatarCID();
   ```

## Security Considerations

1. **Asset Protection**
   - Default assets are read-only
   - IPFS uploads are pinned for persistence
   - Gateway URLs use HTTPS

2. **Environment Separation**
   - Development and production use different asset handling
   - Sensitive configurations are environment-specific

## Maintenance

### Regular Tasks

1. **Asset Updates**
   - Periodically verify default assets exist
   - Check IPFS availability of uploaded assets
   - Update default assets when needed

2. **Configuration Review**
   - Review environment variables
   - Check IPFS gateway status
   - Verify security settings

### Monitoring

Monitor server identity health through:
- Application logs
- IPFS node status
- Asset availability checks
- Gateway response times

## Future Improvements

Planned enhancements for server identity:

1. **Asset Management**
   - Version control for default assets
   - Automated asset optimization
   - Backup gateway support

2. **Configuration**
   - Dynamic asset updates
   - Enhanced monitoring
   - Automated health checks

## Profile Generation

The `convert-keys.js` script generates appropriate profiles:

### Development Profile
```json
{
  "private_key": "5ae8f73d...",
  "public_key": "7f9e8d2c...",
  "npub": "npub1...",
  "nsec": "nsec1...",
  "description": "development profile for nostr-ipfs-file-store",
  "environment": "development",
  "key_storage": "local",
  "metadata": {
    "name": "MaiQR IPFS Service",
    "about": "IPFS file storage service for MaiQR platform",
    "nip05": "ipfs@maiqr.app",
    "website": "https://maiqr.app"
  }
}
```

### Production Profile
```json
{
  "description": "production profile for nostr-ipfs-file-store",
  "environment": "production",
  "key_storage": "supabase",
  "metadata": {
    "name": "MaiQR IPFS Service",
    "about": "IPFS file storage service for MaiQR platform",
    "nip05": "ipfs@maiqr.app",
    "website": "https://maiqr.app"
  }
}
```

Note: Production profiles exclude sensitive key information.
