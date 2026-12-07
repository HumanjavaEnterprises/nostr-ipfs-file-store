# API Reference

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


## Authentication

All API endpoints require Nostr authentication. Include the following headers with each request:

```
x-nostr-pubkey: YOUR_PUBKEY
x-nostr-signature: YOUR_SIGNATURE
```

The signature should be created using the following metadata structure:
```typescript
{
  method: string;    // HTTP method (GET, POST, DELETE)
  path: string;      // Request path
  timestamp: string; // Current timestamp in milliseconds
}
```

## Endpoints

### Health Check
```http
GET /health
```
Returns the health status of various system components including IPFS node, Redis, and storage quotas.

### File Upload
```http
POST /upload
Content-Type: multipart/form-data
```
Upload a file to IPFS with automatic quota checking and validation.

#### Parameters
- `file`: The file to upload (required)
- `retention`: Retention period in days (optional, default: 30)

#### Response
```json
{
  "success": true,
  "cid": "Qm...",
  "size": 1234,
  "quotaRemaining": 1000000
}
```

### Storage Quota
```http
GET /quota
```
Get current storage quota usage and limits.

#### Response
```json
{
  "used": 1234567,
  "limit": 10000000,
  "remaining": 8765433
}
```

### File Status
```http
GET /file/:cid
```
Get information about a specific file including its pinning status and expiration.

### WebSocket Events
Connect to `/ws` for real-time updates:
- File upload progress
- Quota updates
- System health status
- Error notifications

## Key Management API

The Key Management API allows secure storage and retrieval of encrypted keys. All keys are stored in Supabase with Row Level Security (RLS) ensuring users can only access their own keys.

### Endpoints

#### Store or Update a Key
```http
POST /api/keys
Content-Type: application/json

{
  "encrypted_key": "string",  // Encrypted key data
  "key_type": "string"       // Type identifier for the key
}
```

Response:
```json
{
  "message": "Key stored successfully",
  "id": "uuid"
}
```

#### Get a Specific Key
```http
GET /api/keys/:keyType
```

Response:
```json
{
  "id": "uuid",
  "pubkey": "string",
  "encrypted_key": "string",
  "key_type": "string",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

#### List All Keys
```http
GET /api/keys
```

Response:
```json
[
  {
    "id": "uuid",
    "pubkey": "string",
    "encrypted_key": "string",
    "key_type": "string",
    "created_at": "timestamp",
    "updated_at": "timestamp"
  }
]
```

#### Delete a Key
```http
DELETE /api/keys/:keyType
```

Response:
```json
{
  "message": "Key deleted successfully"
}
```

## Error Handling
All endpoints follow a standard error response format:
```json
{
  "error": true,
  "code": "ERROR_CODE",
  "message": "Human readable message"
}
```

## Rate Limiting
- 100 requests per minute per IP
- 50 file uploads per hour per user
- Configurable via environment variables

## Middleware
- Trusted npubs validation
- File size and type validation
- Quota enforcement
- Error handling

### Example Usage

Here's an example of how to use the Key Management API with Node.js:

```javascript
import { getPublicKey, getSignature } from 'nostr-tools';
import crypto from 'crypto';

// Function to encrypt data
async function encryptData(data, password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  
  let encrypted = cipher.update(data, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  
  return {
    encrypted,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex')
  };
}

// Function to decrypt data
async function decryptData(encryptedData, password) {
  const { encrypted, salt, iv, authTag } = encryptedData;
  const key = crypto.pbkdf2Sync(
    password, 
    Buffer.from(salt, 'hex'),
    100000,
    32,
    'sha256'
  );
  
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(iv, 'hex')
  );
  
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  
  return decrypted;
}

// Function to create Nostr signature
function createSignature(privateKey, metadata) {
  const signatureData = JSON.stringify(metadata);
  return getSignature(signatureData, privateKey);
}

// Example usage
async function storeEncryptedKey(apiUrl, privateKey, keyData, keyType, password) {
  const pubkey = getPublicKey(privateKey);
  const timestamp = Date.now().toString();
  
  // Encrypt the key data
  const encryptedData = await encryptData(keyData, password);
  
  // Create signature
  const metadata = {
    method: 'POST',
    path: '/api/keys',
    timestamp
  };
  const signature = createSignature(privateKey, metadata);
  
  // Make API request
  const response = await fetch(`${apiUrl}/api/keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-nostr-pubkey': pubkey,
      'x-nostr-signature': signature
    },
    body: JSON.stringify({
      encrypted_key: JSON.stringify(encryptedData),
      key_type: keyType
    })
  });
  
  return response.json();
}

// Example of storing and retrieving a key
async function example() {
  const apiUrl = 'https://ipfs.maiqr.app';
  const privateKey = 'your_private_key';
  const password = 'your_secure_password';
  const keyData = 'sensitive_data_to_encrypt';
  const keyType = 'ipfs';
  
  try {
    // Store encrypted key
    const stored = await storeEncryptedKey(
      apiUrl,
      privateKey,
      keyData,
      keyType,
      password
    );
    console.log('Stored key:', stored);
    
    // Retrieve and decrypt key
    const retrieved = await retrieveAndDecryptKey(
      apiUrl,
      privateKey,
      keyType,
      password
    );
    console.log('Decrypted data:', retrieved);
  } catch (error) {
    console.error('Error:', error);
  }
}

### Security Considerations

1. **Key Encryption**: Always encrypt sensitive data before sending it to the API. The example above uses AES-256-GCM with PBKDF2 key derivation.

2. **Password Management**: Use strong passwords and consider using a password manager or key derivation function.

3. **Secure Communication**: All API requests should be made over HTTPS.

4. **Key Rotation**: Implement regular key rotation practices and maintain an audit trail of key usage.

5. **Error Handling**: Implement proper error handling and avoid exposing sensitive information in error messages.
