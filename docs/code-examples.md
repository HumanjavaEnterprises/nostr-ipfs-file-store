# Code Examples

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


## Key Management Examples

### TypeScript Client Implementation

Here's a complete TypeScript client implementation for the Key Management API:

```typescript
import { getPublicKey, getSignature } from 'nostr-tools';
import crypto from 'crypto';

interface EncryptedData {
  encrypted: string;
  salt: string;
  iv: string;
  authTag: string;
}

interface KeyRecord {
  id: string;
  pubkey: string;
  encrypted_key: string;
  key_type: string;
  created_at: string;
  updated_at: string;
}

class KeyManagementClient {
  private apiUrl: string;
  private privateKey: string;
  private password: string;

  constructor(apiUrl: string, privateKey: string, password: string) {
    this.apiUrl = apiUrl;
    this.privateKey = privateKey;
    this.password = password;
  }

  private async encryptData(data: string): Promise<EncryptedData> {
    const salt = crypto.randomBytes(16);
    const key = crypto.pbkdf2Sync(this.password, salt, 100000, 32, 'sha256');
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

  private async decryptData(encryptedData: EncryptedData): Promise<string> {
    const { encrypted, salt, iv, authTag } = encryptedData;
    const key = crypto.pbkdf2Sync(
      this.password,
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

  private createSignature(metadata: object): string {
    const signatureData = JSON.stringify(metadata);
    return getSignature(signatureData, this.privateKey);
  }

  private async makeRequest(
    method: string,
    path: string,
    body?: object
  ): Promise<any> {
    const timestamp = Date.now().toString();
    const metadata = { method, path, timestamp };
    const signature = this.createSignature(metadata);
    const pubkey = getPublicKey(this.privateKey);

    const response = await fetch(`${this.apiUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-nostr-pubkey': pubkey,
        'x-nostr-signature': signature
      },
      body: body ? JSON.stringify(body) : undefined
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Request failed');
    }

    return response.json();
  }

  async storeKey(keyData: string, keyType: string): Promise<KeyRecord> {
    const encryptedData = await this.encryptData(keyData);
    const body = {
      encrypted_key: JSON.stringify(encryptedData),
      key_type: keyType
    };

    return this.makeRequest('POST', '/api/keys', body);
  }

  async getKey(keyType: string): Promise<string> {
    const response = await this.makeRequest('GET', `/api/keys/${keyType}`);
    const encryptedData: EncryptedData = JSON.parse(response.encrypted_key);
    return this.decryptData(encryptedData);
  }

  async listKeys(): Promise<KeyRecord[]> {
    return this.makeRequest('GET', '/api/keys');
  }

  async deleteKey(keyType: string): Promise<void> {
    return this.makeRequest('DELETE', `/api/keys/${keyType}`);
  }
}

// Example usage
async function example() {
  const client = new KeyManagementClient(
    'https://ipfs.maiqr.app',
    'your_private_key',
    'your_secure_password'
  );

  try {
    // Store a key
    await client.storeKey('sensitive_data', 'ipfs');
    console.log('Key stored successfully');

    // Get the key
    const key = await client.getKey('ipfs');
    console.log('Retrieved key:', key);

    // List all keys
    const keys = await client.listKeys();
    console.log('All keys:', keys);

    // Delete the key
    await client.deleteKey('ipfs');
    console.log('Key deleted successfully');
  } catch (error) {
    console.error('Error:', error);
  }
}
```

### React Component Example

Here's an example React component that uses the Key Management API:

```typescript
import React, { useState, useEffect } from 'react';
import { KeyManagementClient } from './key-management-client';

interface KeyManagerProps {
  apiUrl: string;
  privateKey: string;
  password: string;
}

export const KeyManager: React.FC<KeyManagerProps> = ({
  apiUrl,
  privateKey,
  password
}) => {
  const [keys, setKeys] = useState<KeyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKeyData, setNewKeyData] = useState('');
  const [newKeyType, setNewKeyType] = useState('');

  const client = new KeyManagementClient(apiUrl, privateKey, password);

  const loadKeys = async () => {
    try {
      setLoading(true);
      const keys = await client.listKeys();
      setKeys(keys);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKeys();
  }, []);

  const handleStoreKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      await client.storeKey(newKeyData, newKeyType);
      setNewKeyData('');
      setNewKeyType('');
      await loadKeys();
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteKey = async (keyType: string) => {
    try {
      setLoading(true);
      await client.deleteKey(keyType);
      await loadKeys();
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div>
      <h2>Key Management</h2>
      
      {error && (
        <div style={{ color: 'red', marginBottom: '1rem' }}>
          Error: {error}
        </div>
      )}

      <form onSubmit={handleStoreKey}>
        <div>
          <label>
            Key Data:
            <input
              type="text"
              value={newKeyData}
              onChange={(e) => setNewKeyData(e.target.value)}
              required
            />
          </label>
        </div>
        <div>
          <label>
            Key Type:
            <input
              type="text"
              value={newKeyType}
              onChange={(e) => setNewKeyType(e.target.value)}
              required
            />
          </label>
        </div>
        <button type="submit">Store Key</button>
      </form>

      <h3>Stored Keys</h3>
      <ul>
        {keys.map((key) => (
          <li key={key.id}>
            {key.key_type}
            <button
              onClick={() => handleDeleteKey(key.key_type)}
              style={{ marginLeft: '1rem' }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
```

### Command Line Example

Here's a simple command-line tool for managing keys:

```typescript
#!/usr/bin/env node
import { program } from 'commander';
import { KeyManagementClient } from './key-management-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new KeyManagementClient(
  process.env.API_URL!,
  process.env.PRIVATE_KEY!,
  process.env.KEY_PASSWORD!
);

program
  .name('key-manager')
  .description('CLI tool for managing encrypted keys');

program
  .command('store')
  .description('Store a new key')
  .argument('<keyData>', 'data to encrypt and store')
  .argument('<keyType>', 'type identifier for the key')
  .action(async (keyData, keyType) => {
    try {
      await client.storeKey(keyData, keyType);
      console.log('Key stored successfully');
    } catch (error) {
      console.error('Error:', error.message);
    }
  });

program
  .command('get')
  .description('Retrieve a key')
  .argument('<keyType>', 'type identifier for the key')
  .action(async (keyType) => {
    try {
      const key = await client.getKey(keyType);
      console.log('Key:', key);
    } catch (error) {
      console.error('Error:', error.message);
    }
  });

program
  .command('list')
  .description('List all keys')
  .action(async () => {
    try {
      const keys = await client.listKeys();
      console.table(keys);
    } catch (error) {
      console.error('Error:', error.message);
    }
  });

program
  .command('delete')
  .description('Delete a key')
  .argument('<keyType>', 'type identifier for the key')
  .action(async (keyType) => {
    try {
      await client.deleteKey(keyType);
      console.log('Key deleted successfully');
    } catch (error) {
      console.error('Error:', error.message);
    }
  });

program.parse();
