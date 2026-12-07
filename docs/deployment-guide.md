# Deployment Guide

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


## Overview

This guide outlines the deployment process for the IPFS File Store service, which follows the same architectural principles as other Maiqr platform services.

## Project Structure

The project follows a standardized structure aligned with other Maiqr services:

```plaintext
.
├── deploy/                 # Deployment configurations
│   ├── nginx/             # Nginx configuration files
│   │   └── ipfs-store.conf
│   └── scripts/           # Deployment scripts
│       ├── config.sh
│       ├── deploy.sh
│       └── ipfs-store.service
├── scripts/               # Utility scripts
│   ├── check-ipfs.js     # Health check utility
│   ├── dev-startup.sh    # Development startup
│   ├── generate-keys.sh  # Key management
│   ├── setup-profile.js  # Profile configuration
│   ├── shutdown.sh       # Graceful shutdown
│   └── startup.sh        # Production startup
└── src/                  # Application source code
```

## Deployment Process

### 1. Initial Setup

```bash
# Clone the repository
git clone https://github.com/your-org/nostr-ipfs-file-store.git
cd nostr-ipfs-file-store

# Install dependencies
npm install

# Generate configuration
./deploy/scripts/config.sh

# Generate required keys
./scripts/generate-keys.sh
```

### 2. System Configuration

#### Nginx Setup
```bash
# Copy Nginx configuration
sudo cp deploy/nginx/ipfs-store.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/ipfs-store.conf /etc/nginx/sites-enabled/

# Test and reload Nginx
sudo nginx -t
sudo systemctl reload nginx
```

#### Systemd Service
```bash
# Copy and enable service
sudo cp deploy/scripts/ipfs-store.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable ipfs-store
sudo systemctl start ipfs-store
```

### 3. Database Setup

#### Supabase Configuration

The application requires specific tables in Supabase. Run the following SQL commands in your Supabase SQL editor:

```sql
-- Create keys table for managing encrypted keys
create table public.keys (
  id uuid default uuid_generate_v4() primary key,
  pubkey text not null,
  encrypted_key text not null,
  key_type text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(pubkey, key_type)
);

-- Enable Row Level Security (RLS)
alter table public.keys enable row level security;

-- Create policy to allow users to only access their own keys
create policy "Users can only access their own keys"
  on public.keys
  for all
  using (auth.uid()::text = pubkey);
```

This setup includes:
- A `keys` table for storing encrypted keys
- Row Level Security to ensure users can only access their own keys
- A unique constraint on pubkey and key_type to prevent duplicates
- Automatic timestamps for created_at and updated_at fields

### 4. Deployment Steps

The deployment process is automated through our deployment script:

```bash
./deploy/scripts/deploy.sh
```

This script:
1. Performs pre-deployment checks
2. Creates necessary backups
3. Updates application code
4. Manages environment configuration
5. Restarts services
6. Verifies deployment success

### 5. Health Checks

After deployment, verify the service health:

```bash
# Check IPFS node and service health
node scripts/check-ipfs.js

# Monitor logs
pm2 logs ipfs-store
```

### 6. Backup and Recovery

Backups are stored in `/opt/backups/ipfs-store/` with the following structure:

```plaintext
/opt/backups/ipfs-store/
├── env/                  # Environment configurations
├── keys/                 # Encryption keys and certificates
└── data/                # IPFS data backups
```

To perform a backup:
```bash
./deploy/scripts/backup.sh
```

To restore from backup:
```bash
./deploy/scripts/restore.sh <backup-date>
```

## Security Considerations

1. File Permissions:
   - All sensitive files: 600
   - Directories: 700
   - Service user: dedicated 'ipfs' user
   - Nginx configuration: 644

2. Environment Security:
   - Production keys stored securely
   - Sensitive data encrypted
   - Regular key rotation
   - Strict access control

3. Monitoring:
   - Regular health checks
   - Log monitoring
   - Resource usage tracking
   - Backup verification

## Troubleshooting

1. Service Issues:
   ```bash
   # Check service status
   sudo systemctl status ipfs-store
   
   # View logs
   journalctl -u ipfs-store -f
   ```

2. IPFS Issues:
   ```bash
   # Check IPFS node
   ./scripts/check-ipfs.js
   
   # Reset IPFS connection
   ./scripts/shutdown.sh
   ./scripts/startup.sh
   ```

3. Common Problems:
   - Port conflicts: Check port availability
   - Permission issues: Verify file permissions
   - Memory issues: Monitor resource usage
   - Network issues: Check connectivity

## Maintenance

Regular maintenance tasks:
1. Log rotation
2. Backup verification
3. Security updates
4. Performance monitoring
5. Resource cleanup

For detailed maintenance procedures, see our [Maintenance Guide](maintenance-guide.md).
