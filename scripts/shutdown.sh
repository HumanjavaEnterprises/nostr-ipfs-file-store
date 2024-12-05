#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Function to stop PM2 processes in reverse order
stop_pm2() {
    echo -e "${GREEN}Stopping PM2 processes...${NC}"
    
    # First stop the file server to prevent new uploads
    if pm2 list | grep -q "ipfs-file-serve"; then
        echo -e "${YELLOW}Stopping file server...${NC}"
        pm2 stop ipfs-file-serve
        sleep 2
        pm2 delete ipfs-file-serve
    fi
    
    # Then stop the IPFS daemon
    if pm2 list | grep -q "ipfs-daemon"; then
        echo -e "${YELLOW}Stopping IPFS daemon...${NC}"
        pm2 stop ipfs-daemon
        sleep 2
        pm2 delete ipfs-daemon
    fi
    
    # Finally stop Redis
    if pm2 list | grep -q "redis-server"; then
        echo -e "${YELLOW}Stopping Redis...${NC}"
        pm2 stop redis-server
        sleep 2
        pm2 delete redis-server
    fi
    
    echo -e "${GREEN}All PM2 processes stopped${NC}"
}

# Function to ensure IPFS shutdown is clean
stop_ipfs() {
    echo -e "${GREEN}Ensuring IPFS shutdown is clean...${NC}"
    
    # Check if IPFS is running
    if pgrep -x "ipfs" > /dev/null; then
        echo -e "${YELLOW}IPFS daemon is running, shutting down gracefully...${NC}"
        
        # Try graceful shutdown first
        if ! ipfs shutdown; then
            echo -e "${YELLOW}Graceful shutdown failed, forcing IPFS to stop...${NC}"
            pkill -x ipfs
        fi
        
        # Wait for IPFS to fully stop
        while pgrep -x "ipfs" > /dev/null; do
            echo -e "${YELLOW}Waiting for IPFS to stop...${NC}"
            sleep 1
        done
    else
        echo -e "${YELLOW}IPFS daemon is not running${NC}"
    fi
}

# Function to cleanup logs
cleanup_logs() {
    echo -e "${GREEN}Cleaning up logs...${NC}"
    LOG_DIR="$PROJECT_ROOT/logs"
    
    if [ -d "$LOG_DIR" ]; then
        # Archive old logs instead of deleting them
        ARCHIVE_DIR="$LOG_DIR/archive"
        mkdir -p "$ARCHIVE_DIR"
        
        # Move logs to archive with timestamp
        TIMESTAMP=$(date +%Y%m%d_%H%M%S)
        for log in "$LOG_DIR"/*.log; do
            if [ -f "$log" ]; then
                mv "$log" "$ARCHIVE_DIR/$(basename "$log").$TIMESTAMP"
            fi
        done
        
        echo -e "${GREEN}Logs archived to $ARCHIVE_DIR${NC}"
    else
        echo -e "${YELLOW}No logs directory found${NC}"
    fi
}

# Function to verify IPFS data persistence
verify_ipfs_data() {
    echo -e "${GREEN}Verifying IPFS data persistence...${NC}"
    IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs"
    
    if [ -d "$IPFS_PATH" ]; then
        echo -e "${GREEN}IPFS data directory exists at: $IPFS_PATH${NC}"
        echo -e "${GREEN}Size of IPFS data:${NC}"
        du -sh "$IPFS_PATH"
    else
        echo -e "${YELLOW}IPFS data directory not found${NC}"
    fi
}

# Main execution
echo -e "${GREEN}🛑 Shutting down Nostr IPFS File Store...${NC}"

# Execute shutdown sequence
stop_pm2
stop_ipfs
cleanup_logs
verify_ipfs_data

echo -e "${GREEN}✅ Shutdown complete${NC}"
