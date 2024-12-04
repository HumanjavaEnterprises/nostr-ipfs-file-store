# Server Identity Setup

This document outlines how the server's identity is configured and managed, including default assets and configuration settings.

## Directory Structure

```
/config
  /assets
    default-avatar.png   # Default profile image for users
```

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

#### Environment Variables
The following environment variables affect server identity:

```env
NODE_ENV=development     # Controls development/production behavior
SERVICE_NAME=           # Server name displayed in logs and metadata
```

## Server Initialization Process

1. **Startup**
   - Server loads environment variables
   - Initializes core services
   - Sets up WebSocket connections

2. **Asset Management**
   - Checks for existence of default assets
   - In production: Uploads assets to IPFS
   - In development: Waits for IPFS node before upload

3. **Identity Verification**
   - Verifies all required assets are available
   - Logs any missing or failed configurations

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
