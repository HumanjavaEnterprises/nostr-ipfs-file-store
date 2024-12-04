#!/bin/bash
set -e

# Configuration
DEPLOY_DIR="./deploy"
PM2_NAME="nostr-ipfs-file-store"
BACKUP_DIR="./backups"
BACKUP_ENV="$BACKUP_DIR/env.backup"
BACKUP_TIMESTAMP="$BACKUP_DIR/backup_time"
MAX_BACKUPS=6
MAX_DAYS=60

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Function to rotate old backups
rotate_backups() {
    local backup_dir=$1
    echo -e "${YELLOW}Rotating old backups...${NC}"
    
    # Create dated backup directory
    local current_date=$(date +%Y%m%d_%H%M%S)
    local new_backup_dir="${backup_dir}/backup_${current_date}"
    mkdir -p "$new_backup_dir"
    
    # Move current backup to dated directory if it exists
    if [ -f "$BACKUP_ENV" ]; then
        mv "$BACKUP_ENV" "${new_backup_dir}/env.backup"
    fi
    if [ -f "$BACKUP_TIMESTAMP" ]; then
        mv "$BACKUP_TIMESTAMP" "${new_backup_dir}/backup_time"
    fi
    
    # Delete old backups
    local backup_count=$(ls -1d ${backup_dir}/backup_* 2>/dev/null | wc -l)
    local cutoff_date=$(date -v-${MAX_DAYS}d +%Y%m%d_%H%M%S)
    
    # Process each backup directory
    for backup in ${backup_dir}/backup_*; do
        if [ -d "$backup" ]; then
            backup_date=$(basename "$backup" | cut -d'_' -f2-)
            
            # Delete if older than MAX_DAYS
            if [[ "$backup_date" < "$cutoff_date" ]]; then
                echo "Removing old backup: $backup (older than ${MAX_DAYS} days)"
                rm -rf "$backup"
                continue
            fi
            
            # Keep track of remaining backups for MAX_BACKUPS check
            remaining_backups+=("$backup")
        fi
    done
    
    # Sort remaining backups by date (oldest first) and remove excess
    if [ ${#remaining_backups[@]} -gt $MAX_BACKUPS ]; then
        local excess=$((${#remaining_backups[@]} - $MAX_BACKUPS))
        for ((i=0; i<$excess; i++)); do
            echo "Removing excess backup: ${remaining_backups[$i]}"
            rm -rf "${remaining_backups[$i]}"
        done
    fi
}

echo -e "${GREEN}Starting IPFS File Store deployment...${NC}"

# Create backup directory with proper isolation
mkdir -p $BACKUP_DIR
chmod 700 $BACKUP_DIR

# Backup existing deployment
if [ -d $DEPLOY_DIR ]; then
    echo -e "${YELLOW}Backing up existing deployment...${NC}"
    if [ -f $DEPLOY_DIR/.env ]; then
        # Verify this is indeed our env file
        if grep -q "IPFS_" $DEPLOY_DIR/.env; then
            cp $DEPLOY_DIR/.env $BACKUP_ENV
            date +%s > $BACKUP_TIMESTAMP
            # Rotate backups after successful backup
            rotate_backups "$BACKUP_DIR"
        else
            echo -e "${RED}Warning: Found unexpected .env file. Skipping backup to prevent corruption.${NC}"
            exit 1
        fi
    fi
    mv $DEPLOY_DIR ${DEPLOY_DIR}.old
fi

# Initial IPFS setup if needed
if [ ! -d "$DEPLOY_DIR/.ipfs" ]; then
    echo -e "${YELLOW}Initializing IPFS...${NC}"
    mkdir -p "$DEPLOY_DIR/.ipfs"
    IPFS_PATH="$DEPLOY_DIR/.ipfs" ipfs init
    # Configure IPFS
    IPFS_PATH="$DEPLOY_DIR/.ipfs" ipfs config Addresses.API "/ip4/0.0.0.0/tcp/5001"
    IPFS_PATH="$DEPLOY_DIR/.ipfs" ipfs config Addresses.Gateway "/ip4/0.0.0.0/tcp/8080"
    IPFS_PATH="$DEPLOY_DIR/.ipfs" ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["*"]'
    IPFS_PATH="$DEPLOY_DIR/.ipfs" ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["PUT", "POST", "GET"]'
fi

echo -e "${GREEN}Setting up application...${NC}"
cd $DEPLOY_DIR

# Install dependencies
echo -e "${YELLOW}Installing dependencies...${NC}"
npm install

# Build the application
echo -e "${YELLOW}Building application...${NC}"
npm run build

# Restore environment configuration with validation
if [ -f $BACKUP_ENV ] && [ -f $BACKUP_TIMESTAMP ]; then
    BACKUP_TIME=$(cat $BACKUP_TIMESTAMP)
    CURRENT_TIME=$(date +%s)
    BACKUP_AGE=$((CURRENT_TIME - BACKUP_TIME))
    
    # Only restore if backup is less than MAX_DAYS old
    if [ $BACKUP_AGE -lt $((MAX_DAYS * 24 * 60 * 60)) ]; then
        echo -e "${YELLOW}Restoring environment configuration...${NC}"
        cp $BACKUP_ENV $DEPLOY_DIR/.env
    else
        echo -e "${RED}Backup is too old (${MAX_DAYS} days). Please provide a new .env file.${NC}"
        exit 1
    fi
else
    echo -e "${RED}No valid backup found. Please provide a new .env file.${NC}"
    exit 1
fi

# Create log directory
mkdir -p logs

# Setup PM2
echo -e "${YELLOW}Configuring PM2...${NC}"
pm2 delete all >/dev/null 2>&1 || true
pm2 start ecosystem.config.cjs --env production
pm2 save

# Setup PM2 startup script
pm2 startup

echo -e "${GREEN}Deployment complete!${NC}"
echo -e "${YELLOW}To view logs:${NC}"
echo "  IPFS: pm2 logs ipfs-daemon"
echo "  Application: pm2 logs ipfs-file-serve"
