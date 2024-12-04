#!/bin/bash
set -e

# Safety check for script location
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ "$SCRIPT_DIR" == *"/nostr-ipfs-file-store" ]]; then
    echo -e "\n❌ \033[1;31mERROR: Deploy script cannot be run from within the project directory!\033[0m"
    echo -e "\n⚠️  Please follow these steps:\n"
    echo -e "1. Copy the deploy script to the parent directory:"
    echo -e "   \033[1;36mcp deploy.sh ../deploy-ipfs.sh\033[0m"
    echo -e "\n2. Change to the parent directory:"
    echo -e "   \033[1;36mcd ..\033[0m"
    echo -e "\n3. Make the script executable:"
    echo -e "   \033[1;36mchmod +x deploy-ipfs.sh\033[0m"
    echo -e "\n4. Run the deployment:"
    echo -e "   \033[1;36m./deploy-ipfs.sh\033[0m"
    echo -e "\nFor more information, please read the deployment section in README.md\n"
    exit 1
fi

# Configuration
DEPLOY_DIR="/opt/nostr-ipfs-file-store"
PM2_NAME="ipfs-file-store"
BACKUP_DIR="/opt/backups/ipfs-store"
BACKUP_ENV="$BACKUP_DIR/env.backup"
BACKUP_KEYS="$BACKUP_DIR/keys"
BACKUP_IPFS="$BACKUP_DIR/ipfs"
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
    if [ -d "$BACKUP_IPFS" ]; then
        mv "$BACKUP_IPFS" "${new_backup_dir}/ipfs"
    fi
    
    # Remove backups older than MAX_DAYS
    find "$backup_dir" -type d -name "backup_*" -mtime +$MAX_DAYS -exec rm -rf {} \;
    
    # Keep only last MAX_BACKUPS
    ls -dt "${backup_dir}"/backup_* | tail -n +$((MAX_BACKUPS + 1)) | xargs -r rm -rf
}

echo -e "${GREEN}Starting IPFS File Store deployment...${NC}"

# Create backup directory with proper isolation
mkdir -p $BACKUP_DIR
chmod 700 $BACKUP_DIR

# Backup existing deployment
if [ -d $DEPLOY_DIR ]; then
    echo -e "${YELLOW}Backing up existing deployment...${NC}"
    if [ -f $DEPLOY_DIR/.env ]; then
        cp $DEPLOY_DIR/.env $BACKUP_ENV
        date +%s > $BACKUP_TIMESTAMP
    fi
    if [ -d $DEPLOY_DIR/.keys ]; then
        cp -r $DEPLOY_DIR/.keys $BACKUP_KEYS
    fi
    if [ -d $DEPLOY_DIR/.ipfs ]; then
        cp -r $DEPLOY_DIR/.ipfs $BACKUP_IPFS
    fi
    # Rotate backups after successful backup
    rotate_backups "$BACKUP_DIR"
fi

# Clone/update repository
if [ ! -d "${DEPLOY_DIR}" ]; then
    echo -e "${YELLOW}Cloning repository...${NC}"
    git clone https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store.git $DEPLOY_DIR
else
    echo -e "${YELLOW}Updating repository...${NC}"
    cd $DEPLOY_DIR
    git fetch origin
    git reset --hard origin/main
fi

cd $DEPLOY_DIR

# Restore configuration files
if [ -f $BACKUP_ENV ]; then
    echo -e "${YELLOW}Restoring .env file...${NC}"
    cp $BACKUP_ENV $DEPLOY_DIR/.env
else
    echo -e "${RED}No .env backup found. Please create one manually.${NC}"
    exit 1
fi

if [ -d $BACKUP_KEYS ]; then
    echo -e "${YELLOW}Restoring .keys directory...${NC}"
    cp -r $BACKUP_KEYS $DEPLOY_DIR/.keys
else
    echo -e "${YELLOW}Generating new keys...${NC}"
    ./scripts/generate-keys.sh --env production
fi

if [ -d $BACKUP_IPFS ]; then
    echo -e "${YELLOW}Restoring IPFS data...${NC}"
    cp -r $BACKUP_IPFS $DEPLOY_DIR/.ipfs
else
    echo -e "${YELLOW}Initializing new IPFS node...${NC}"
    ./scripts/config.sh
fi

# Install dependencies
echo -e "${YELLOW}Installing dependencies...${NC}"
npm install --production

# Build the project
echo -e "${YELLOW}Building the project...${NC}"
npm run build

# Update PM2 configuration
echo -e "${YELLOW}Updating PM2 configuration...${NC}"
pm2 delete $PM2_NAME 2>/dev/null || true
pm2 start ecosystem.config.cjs

# Wait for service to start and check health
echo -e "${YELLOW}Waiting for service to start...${NC}"
sleep 5
if curl -s http://localhost:3001/api/health | grep -q "ok"; then
    echo -e "${GREEN}Service is healthy!${NC}"
else
    echo -e "${RED}Service health check failed!${NC}"
    echo -e "${YELLOW}Check logs with: pm2 logs $PM2_NAME${NC}"
fi

echo -e "${GREEN}Deployment complete!${NC}"
echo -e "${YELLOW}Important paths:${NC}"
echo "  - Application: $DEPLOY_DIR"
echo "  - Backups: $BACKUP_DIR"
echo "  - IPFS data: $DEPLOY_DIR/.ipfs"
echo "  - Keys: $DEPLOY_DIR/.keys"
