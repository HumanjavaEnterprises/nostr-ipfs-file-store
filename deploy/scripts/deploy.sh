#!/bin/bash
set -e

# Configuration
DEPLOY_DIR="./deploy"
PM2_NAME="nostr-ipfs-file-store"
BACKUP_DIR="./backups"
BACKUP_ENV="$BACKUP_DIR/env.backup"
BACKUP_KEYS="$BACKUP_DIR/keys"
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
    
    # Move current backups to dated directory if they exist
    if [ -f "$BACKUP_ENV" ]; then
        mv "$BACKUP_ENV" "${new_backup_dir}/env.backup"
    fi
    if [ -d "$BACKUP_KEYS" ]; then
        mv "$BACKUP_KEYS" "${new_backup_dir}/keys"
    fi
    
    # Remove backups older than MAX_DAYS
    find "$backup_dir" -type d -name "backup_*" -mtime +$MAX_DAYS -exec rm -rf {} \;
    
    # Keep only last MAX_BACKUPS
    ls -dt "${backup_dir}"/backup_* | tail -n +$((MAX_BACKUPS + 1)) | xargs -r rm -rf
}

echo -e "${GREEN}Starting IPFS File Store deployment...${NC}"

# Create backup directory with proper isolation
mkdir -p $BACKUP_DIR

# Backup existing environment and keys if they exist
if [ -f ".env" ]; then
    echo -e "${YELLOW}Backing up .env file...${NC}"
    cp .env "$BACKUP_ENV"
fi

if [ -d ".keys" ]; then
    echo -e "${YELLOW}Backing up .keys directory...${NC}"
    cp -r .keys "$BACKUP_KEYS"
fi

# Rotate old backups
rotate_backups "$BACKUP_DIR"

# Stop existing services
echo -e "${YELLOW}Stopping existing services...${NC}"
pm2 stop $PM2_NAME || true
pm2 delete $PM2_NAME || true

# Clean and prepare deploy directory
echo -e "${YELLOW}Preparing deploy directory...${NC}"
rm -rf $DEPLOY_DIR
mkdir -p $DEPLOY_DIR

# Copy all files except node_modules and backups
echo -e "${YELLOW}Copying files...${NC}"
rsync -av --progress . $DEPLOY_DIR \
    --exclude node_modules \
    --exclude $BACKUP_DIR \
    --exclude .git \
    --exclude .env \
    --exclude .keys

# Restore .env and .keys if they exist in backup
if [ -f "$BACKUP_ENV" ]; then
    echo -e "${YELLOW}Restoring .env file...${NC}"
    cp "$BACKUP_ENV" "$DEPLOY_DIR/.env"
fi

if [ -d "$BACKUP_KEYS" ]; then
    echo -e "${YELLOW}Restoring .keys directory...${NC}"
    cp -r "$BACKUP_KEYS" "$DEPLOY_DIR/.keys"
else
    echo -e "${RED}No key backup found. Please run generate-keys.sh with --env production${NC}"
    exit 1
fi

# Install dependencies
echo -e "${YELLOW}Installing dependencies...${NC}"
cd $DEPLOY_DIR
npm install --production

# Build the project
echo -e "${YELLOW}Building the project...${NC}"
npm run build

# Start the service with PM2
echo -e "${YELLOW}Starting service with PM2...${NC}"
pm2 start ecosystem.config.cjs

echo -e "${GREEN}Deployment completed successfully!${NC}"
echo -e "${YELLOW}Checking service health...${NC}"

# Wait for service to start and check health
sleep 5
if curl -s http://localhost:3001/api/health | grep -q "ok"; then
    echo -e "${GREEN}Service is healthy!${NC}"
else
    echo -e "${RED}Service health check failed!${NC}"
    echo -e "${YELLOW}Check logs with: pm2 logs $PM2_NAME${NC}"
fi
