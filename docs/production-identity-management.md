# Production Identity and Credential Management

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


This document outlines how server identities, API keys, and credentials are managed in production environments.

## ⚠️ CRITICAL SECURITY WARNING ⚠️

**YOUR SERVER'S PRIVATE KEYS ARE ABSOLUTELY CRITICAL AND IRREPLACEABLE!**

### Why These Keys Are Critical:
- They represent your server's permanent identity
- They control access to all files stored by your server
- They CANNOT be recovered if lost
- If compromised, an attacker could impersonate your server

### REQUIRED Key Storage Steps:
1. **IMMEDIATELY** after generating keys:
   - Write down BOTH hex and nsec formats
   - Store in AT LEAST TWO secure, offline locations
   - Use a password manager's secure notes feature
   - Consider a physical backup in a secure location

2. **NEVER**:
   - Store keys in cloud services
   - Share keys over chat or email
   - Commit keys to version control
   - Leave keys in easily accessible files

**YOU ARE SOLELY RESPONSIBLE FOR SECURING THESE KEYS**

If you lose these keys:
- Your server's identity will be permanently lost
- You'll need to deploy a new server with new keys
- All existing file references will break
- Recovery will be extremely difficult or impossible

## Overview

In production, server identities and credentials are managed through two primary mechanisms:
1. Supabase Database (primary source for production)
2. Local `.keys` directory (development only)

## Key Generation Process

### Development Mode
In development mode:
1. Keys are generated using `./scripts/generate-keys.sh --env development`
2. Keys are stored locally in `.keys/nostr_profile.json`
3. The profile includes:
   - Private and public keys (hex format)
   - npub and nsec keys (Nostr format)
   - Server metadata (name, about, etc.)
   - Profile picture (uploaded to IPFS if available)

### Production Mode
In production mode:
1. Configure Supabase credentials in `.env`:
   ```env
   SUPABASE_URL=your-project-url
   SUPABASE_KEY=your-anon-key
   ```

2. Generate keys using `./scripts/generate-keys.sh --env production`
   - Keys are displayed ONCE and must be stored securely
   - Keys are NOT saved to any local files
   - Profile JSON excludes sensitive keys
   - Profile indicates `key_storage: "supabase"`

3. Store the generated keys securely:
   - Private Key (hex): For environment variables
   - Public Key (hex): For environment variables
   - Private Key (nsec): For secure backup
   - Public Key (npub): For public identification

## Supabase Configuration

### Server Identity Table Structure

```sql
CREATE TABLE server_identities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    server_id VARCHAR NOT NULL UNIQUE,
    nostr_public_key VARCHAR NOT NULL,
    nostr_private_key VARCHAR NOT NULL,
    ipfs_identity JSON,
    default_avatar_cid VARCHAR,
    api_keys JSON,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger for updating updated_at
CREATE TRIGGER set_timestamp
    BEFORE UPDATE ON server_identities
    FOR EACH ROW
    EXECUTE FUNCTION trigger_set_timestamp();
```

### Accessing Server Identity

```typescript
interface ServerIdentity {
  server_id: string;
  nostr_public_key: string;
  nostr_private_key: string;
  ipfs_identity: {
    peer_id: string;
    private_key: string;
  };
  default_avatar_cid: string;
  api_keys: {
    ipfs_cluster?: string;
    pinning_service?: string;
    metrics_service?: string;
  };
}

// Fetch server identity from Supabase
async function getServerIdentity(): Promise<ServerIdentity> {
  const { data, error } = await supabase
    .from('server_identities')
    .select()
    .eq('server_id', process.env.SERVER_ID)
    .single();

  if (error) throw error;
  return data;
}
```

## Local Keys Directory

The `.keys` directory serves as a fallback and initialization mechanism:

```
.keys/
  ├── nostr_profile.json    # Nostr identity and profile
  ├── ipfs_identity.json    # IPFS node identity
  └── api_keys.json         # External service API keys
```

### File Formats

#### nostr_profile.json
```json
{
  "public_key": "npub...",
  "private_key": "nsec...",
  "profile": {
    "name": "MAIQR File Store",
    "about": "IPFS-based file storage for Nostr",
    "picture": "ipfs://..."
  }
}
```

#### ipfs_identity.json
```json
{
  "peer_id": "12D3KooW...",
  "private_key": "CAESQG...",
  "addresses": [
    "/ip4/127.0.0.1/tcp/4001",
    "/ip4/127.0.0.1/tcp/4002/ws"
  ]
}
```

## Initialization Process

1. **Server Startup**
   ```typescript
   async function initializeServerIdentity() {
     try {
       // Try Supabase first
       const identity = await getServerIdentity();
       return identity;
     } catch (error) {
       // Fall back to local keys
       return loadLocalIdentity();
     }
   }
   ```

2. **Environment Variables**
   ```env
   # Server Identity
   SERVER_ID=maiqr-store-1
   NODE_ENV=production
   
   # Supabase Configuration
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_KEY=your-service-role-key
   
   # Fallback Configuration
   USE_LOCAL_KEYS=false  # Set to true to force local key usage
   ```

## Security Considerations

### Key Storage
- Private keys are encrypted at rest in Supabase
- Local keys are stored with restricted permissions (600)
- Keys are never logged or exposed in error messages

### Access Control
```typescript
// Example of secure key access
class CredentialManager {
  private static instance: CredentialManager;
  private credentials: Map<string, string> = new Map();

  private constructor() {
    // Initialize with restricted permissions
    process.umask(0o077);
  }

  public async getCredential(key: string): Promise<string> {
    if (this.credentials.has(key)) {
      return this.credentials.get(key)!;
    }
    
    // Fetch from Supabase with encryption
    const credential = await this.fetchSecureCredential(key);
    this.credentials.set(key, credential);
    return credential;
  }
}
```

## Deployment Process

### Initial Setup
1. Generate new server identity:
   ```bash
   ./scripts/generate-server-identity.sh --env production
   ```

2. Upload to Supabase:
   ```bash
   ./scripts/upload-identity.sh --server-id maiqr-store-1
   ```

### Key Rotation
```bash
# Rotate Nostr keys
./scripts/rotate-keys.sh --type nostr

# Rotate IPFS identity
./scripts/rotate-keys.sh --type ipfs

# Rotate API keys
./scripts/rotate-keys.sh --type api
```

## Monitoring and Maintenance

### Health Checks
```typescript
async function checkIdentityHealth() {
  // Check Supabase connection
  const supabaseHealth = await checkSupabaseConnection();
  
  // Verify key integrity
  const keyIntegrity = await verifyKeyIntegrity();
  
  // Check IPFS identity
  const ipfsHealth = await verifyIpfsIdentity();
  
  return {
    supabase: supabaseHealth,
    keys: keyIntegrity,
    ipfs: ipfsHealth
  };
}
```

### Backup Procedures
1. Automated daily backups to secure storage
2. Encrypted backup of all credentials
3. Regular validation of backup integrity

## Emergency Procedures

### Key Compromise Response
1. Immediate key rotation
2. Revocation of compromised credentials
3. Audit of affected systems
4. Notification to connected services

### Fallback Procedure
```typescript
async function emergencyFallback() {
  // Disable Supabase connection
  await disableSupabaseConnection();
  
  // Switch to local keys
  process.env.USE_LOCAL_KEYS = 'true';
  
  // Notify administrators
  await notifyAdministrators('EMERGENCY_FALLBACK_ACTIVATED');
  
  // Initialize with local keys
  return loadLocalIdentity();
}
```

## Best Practices

1. **Regular Audits**
   - Weekly key usage review
   - Monthly permission audit
   - Quarterly rotation of non-identity keys

2. **Access Control**
   - Principle of least privilege
   - Regular permission review
   - Audit logging of all key access

3. **Monitoring**
   - Real-time key usage monitoring
   - Anomaly detection
   - Automated health checks

## Future Improvements

1. **Enhanced Security**
   - Hardware Security Module (HSM) integration
   - Multi-region key replication
   - Advanced threat detection

2. **Automation**
   - Automated key rotation
   - Self-healing capabilities
   - Improved backup procedures

3. **Monitoring**
   - Advanced metrics collection
   - Predictive failure detection
   - Enhanced audit logging

## Key Generation and Storage

### Initial Key Generation

1. On your production server, run:
```bash
./scripts/generate-keys.sh --env production
```

2. The script will:
   - Generate a new Nostr keypair
   - Display both hex and Nostr formats (npub/nsec)
   - Offer to convert to a 24-word seed phrase (recommended)
   - Create a production profile JSON (without sensitive keys)
   - Store only the public key and metadata in Supabase

3. Copy the generated hex keys to your production `.env` file:
   ```bash
   NOSTR_HEX_PRIVATE_KEY=<64-char-hex>  # Your server's private key in hex format
   NOSTR_HEX_PUBLIC_KEY=<64-char-hex>   # Your server's public key in hex format
   ```

### Seed Phrase Backup (Recommended)

For long-term deployments, we recommend using the seed phrase backup option:

1. When generating keys, choose 'yes' when asked about seed phrase conversion
2. The script will convert your private key to a 24-word seed phrase
3. Benefits of seed phrases:
   - Easier to write down by hand
   - Less prone to transcription errors
   - Familiar format (similar to crypto wallets)
   - Can be split for secure storage

You can also convert existing keys to seed phrases:
```bash
node scripts/nostr-seed.js --to-seed nsec1...
```

To recover keys from a seed phrase:
```bash
node scripts/nostr-seed.js --to-nsec "word1 word2 ... word24"
```

## What Gets Stored Where

### Stored in Supabase (Public Information):
- Public key (hex format only)
- Server metadata (name, about, nip05)
- Environment information
- Deployment timestamp
- Server identifier

### NEVER Stored in Supabase:
- Private keys (any format)
- nsec/npub pairs
- Seed phrases
- Any sensitive credentials

### Stored in Server .env:
- Hex format keys only
- Access restricted to server process

### Must Be Stored by You:
- Private key (hex format)
- Private key (nsec format)
- Seed phrase (if generated)
- Public key (hex format)
- Public key (npub format)
- Secure backup of all formats

## Environment Variables

The following variables must be set in your production environment:

```bash
# Required Nostr Keys
NOSTR_HEX_PRIVATE_KEY=  # 64-character hex private key
NOSTR_HEX_PUBLIC_KEY=   # 64-character hex public key

# Required for key storage
SUPABASE_URL=           # Your Supabase project URL
SUPABASE_KEY=           # Your Supabase anon/service key

# Key management mode
KEY_MANAGEMENT_MODE=production
```

## Rotating Keys

To rotate keys in production:

1. Generate new keys as described above
2. Update the `.env` file with new hex keys
3. Restart the server to load new keys
4. Update any external services with the new public key
5. Securely archive the old keys

Remember to update both hex and Nostr format keys in your secure storage.
