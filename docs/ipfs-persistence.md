# IPFS Data Persistence Testing

## Overview
This document outlines the testing performed to verify IPFS data persistence across server restarts and shutdowns. The tests confirm that our implementation properly maintains pinned files and IPFS configuration between service restarts.

## Test Procedure

### 1. Initial Setup
- IPFS daemon running on port 5001
- File server running on port 3001
- Local IPFS gateway accessible on port 8080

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

### 4. Data Persistence Verification
We verified persistence by:
1. Checking previously pinned content (CID: QmXWDBEFC79nnU8wtBKq7o7Ejqas7LoR1oPHUYF4UkZLfn)
2. Confirming pin status via IPFS API: `curl -X POST http://localhost:5001/api/v0/pin/ls`
3. Verifying content accessibility through local gateway: `http://localhost:8080/ipfs/[CID]`

## Results
- ✅ IPFS daemon successfully maintains pinned content across restarts
- ✅ File server reconnects to IPFS node properly
- ✅ Previously pinned content remains accessible
- ✅ Local gateway continues to serve content after restart

## Implementation Details
- IPFS data is stored in `./deploy/.ipfs/`
- Shutdown script ensures clean process termination
- Startup script includes health checks
- Environment variables control IPFS connection settings

## Best Practices
1. Always use the provided scripts for startup and shutdown
2. Monitor the health endpoint (`/api/health`) after restarts
3. Verify IPFS connectivity before performing file operations
4. Check logs in case of connection issues
