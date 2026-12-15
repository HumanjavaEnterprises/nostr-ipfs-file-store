# IPFS Data Persistence Testing

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


## Overview
This document outlines the testing performed to verify IPFS data persistence across server restarts and shutdowns. The tests confirm that our implementation properly maintains pinned files and IPFS configuration between service restarts.

## Test Procedure

### 1. Initial Setup
```bash
# Environment Configuration
IPFS_HOST=localhost
IPFS_PORT=5001
IPFS_PROTOCOL=http
IPFS_API=http://localhost:5001
IPFS_PUBLIC_GATEWAY=https://ipfs.io
IPFS_PATH=./data/ipfs

# File Expiration Settings
ENABLE_FILE_EXPIRATION=true
FILE_EXPIRATION_DAYS=90
CLEANUP_INTERVAL_HOURS=24
KEEP_PINNED_FILES=true
```

### 2. Shutdown Process
Using the `shutdown.sh` script, we:
- Gracefully stop the file server
- Stop the IPFS daemon
- Verify IPFS data directory exists
- Archive logs for debugging purposes

### 3. Restart Process
Using the `startup.sh` script, we:
- Start the IPFS daemon
- Initialize the file server
- Verify health endpoint accessibility

### 4. Health Check Verification
```bash
# Check IPFS node health
curl http://localhost:5001/health/ipfs

# Verify peer connections
curl http://localhost:5001/health/peers

# Check repository status
curl http://localhost:5001/health/repo
```

### 5. File Management Tests

#### Upload and Pin Test
```bash
# Upload test file
curl -X POST -F "file=@test.jpg" http://localhost:5001/api/upload

# Verify file is pinned
curl http://localhost:5001/api/pins

# Check file accessibility
curl http://localhost:8080/ipfs/<CID>
```

#### Expiration Management Test
```bash
# Upload test file with expiration
curl -X POST -F "file=@test.jpg" -F "expires=true" http://localhost:5001/api/upload

# Verify expiration status
curl http://localhost:5001/api/file/<CID>/status

# Force cleanup (for testing)
curl -X POST http://localhost:5001/api/maintenance/cleanup
```

### 6. Data Persistence Verification
We verified persistence by:
1. Checking previously pinned content (CID: QmXWDBEFC79nnU8wtBKq7o7Ejqas7LoR1oPHUYF4UkZLfn)
2. Confirming pin status via IPFS API: `curl -X POST http://localhost:5001/api/v0/pin/ls`
3. Verifying content accessibility through local gateway: `http://localhost:8080/ipfs/[CID]`

After service restart:
```bash
# Verify IPFS node reconnection
curl http://localhost:5001/api/v0/id

# Check pinned files persistence
curl http://localhost:5001/api/pins

# Verify file accessibility
curl http://localhost:8080/ipfs/<CID>
```

## Results
- IPFS daemon successfully maintains pinned content across restarts
- File server reconnects to IPFS node properly
- Previously pinned content remains accessible
- Local gateway continues to serve content after restart

## Implementation Details
- IPFS data is stored in `./deploy/.ipfs/`. The directory is created at deploy time
  (`deploy/scripts/config.sh` runs `ipfs init`) and is never committed: it holds the node's
  private identity key. It is listed in `.gitignore`.
- Shutdown script ensures clean process termination
- Startup script includes health checks
- Environment variables control IPFS connection settings

## New Features and Considerations

### 1. File Expiration Management
- Automatic file cleanup based on age
- Configurable expiration periods
- Protection for pinned files
- Manual cleanup triggers

### 2. Enhanced Health Monitoring
- Comprehensive health endpoints
- Repository statistics
- Peer connection tracking
- Performance metrics

### 3. Improved Error Handling
- Detailed error logging
- Automatic reconnection
- Rate limiting protection
- Upload validation

### 4. Configuration Management
- Environment-based configuration
- Public gateway support
- Flexible IPFS connection options
- Customizable maintenance settings

## Best Practices
1. Always use the provided scripts for startup and shutdown
2. Monitor the health endpoint (`/api/health`) after restarts
3. Verify IPFS connectivity before performing file operations
4. Check logs in case of connection issues
