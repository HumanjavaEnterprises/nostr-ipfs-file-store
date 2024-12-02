#!/bin/bash
set -e

# Safety check for script location
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ "$SCRIPT_DIR" == *"/ipfs.noster-file-store" ]]; then
    echo -e "\n❌ \033[1;31mERROR: Deploy script cannot be run from within the project directory!\033[0m"
    echo -e "\n⚠️  Please follow these steps:\n"
    echo -e "1. Copy the deploy script to the parent directory:"
    echo -e "   \033[1;36mcp deploy.sh ../deploy-ipfs-noster.sh\033[0m"
    echo -e "\n2. Change to the parent directory:"
    echo -e "   \033[1;36mcd ..\033[0m"
    echo -e "\n3. Make the script executable:"
    echo -e "   \033[1;36mchmod +x deploy-ipfs-noster.sh\033[0m"
    echo -e "\n4. Run the deployment:"
    echo -e "   \033[1;36m./deploy-ipfs-noster.sh\033[0m"
    echo -e "\nFor more information, please read the deployment section in README.md\n"
    exit 1
fi

# Configuration
REMOTE_USER="root"
REMOTE_HOST="your-digitalocean-ip"
REMOTE_DIR="/opt/ipfs.noster-file-store"
PM2_NAME="ipfs.noster-file-store"
BACKUP_DIR="/opt/backups/ipfs.noster-file-store"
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

echo -e "${GREEN}Deploying IPFS Noster File Store to DigitalOcean...${NC}"

# Deploy to remote server
ssh $REMOTE_USER@$REMOTE_HOST bash -c "'
    set -e

    echo \"${GREEN}Setting up deployment...${NC}\"
    
    # Create backup directory with proper isolation
    mkdir -p $BACKUP_DIR
    chmod 700 $BACKUP_DIR

    # Define the rotate_backups function on remote
    $(declare -f rotate_backups)

    # Backup existing deployment and env if they exist
    if [ -d $REMOTE_DIR ]; then
        echo \"${YELLOW}Backing up existing deployment...${NC}\"
        if [ -f $REMOTE_DIR/.env ]; then
            # Verify this is indeed an IPFS Noster File Store env file
            if grep -q \"IPFS_\" $REMOTE_DIR/.env; then
                cp $REMOTE_DIR/.env $BACKUP_ENV
                date +%s > $BACKUP_TIMESTAMP
                # Rotate backups after successful backup
                rotate_backups \"$BACKUP_DIR\"
            else
                echo \"${RED}Warning: Found unexpected .env file. Skipping backup to prevent corruption.${NC}\"
                exit 1
            fi
        fi
        mv $REMOTE_DIR ${REMOTE_DIR}.old
    fi

    # Create new directory
    mkdir -p $REMOTE_DIR
'"

# Copy files to the server
echo -e "${GREEN}Copying files...${NC}"
rsync -azP --exclude 'node_modules' \
           --exclude '.git' \
           --exclude 'data' \
           --exclude '.env' \
           ./ $REMOTE_USER@$REMOTE_HOST:$REMOTE_DIR/

# Continue remote deployment
ssh $REMOTE_USER@$REMOTE_HOST bash -c "'
    cd $REMOTE_DIR

    # Restore environment configuration with validation
    if [ -f $BACKUP_ENV ] && [ -f $BACKUP_TIMESTAMP ]; then
        BACKUP_TIME=\$(cat $BACKUP_TIMESTAMP)
        CURRENT_TIME=\$(date +%s)
        BACKUP_AGE=\$((CURRENT_TIME - BACKUP_TIME))
        
        # Only restore if backup is less than 1 hour old
        if [ \$BACKUP_AGE -lt 3600 ]; then
            echo \"${GREEN}Restoring environment configuration...${NC}\"
            if grep -q \"IPFS_\" $BACKUP_ENV; then
                cp $BACKUP_ENV .env
            else
                echo \"${RED}Error: Backup env file appears to be invalid. Aborting.${NC}\"
                exit 1
            fi
        else
            echo \"${RED}Error: Backup env file is too old (>1 hour). Aborting for safety.${NC}\"
            exit 1
        fi
    fi

    echo \"${GREEN}Installing dependencies...${NC}\"
    npm install

    echo \"${GREEN}Setting proper permissions...${NC}\"
    chown -R root:root .
    chmod -R 755 .

    # Preserve IPFS data if it exists
    if [ -d ${REMOTE_DIR}.old/data ]; then
        echo \"${GREEN}Preserving IPFS data...${NC}\"
        cp -r ${REMOTE_DIR}.old/data .
    fi

    # Update PM2 process
    if pm2 list | grep -q \"$PM2_NAME\"; then
        echo \"${GREEN}Reloading existing PM2 process...${NC}\"
        pm2 reload $PM2_NAME
    else
        echo \"${GREEN}Starting new PM2 process...${NC}\"
        pm2 start ecosystem.config.js
    fi

    # Save PM2 process list without affecting other processes
    pm2 save

    # Clean up old deployment
    if [ -d ${REMOTE_DIR}.old ]; then
        rm -rf ${REMOTE_DIR}.old
    fi

    echo \"${GREEN}Deployment completed!${NC}\"
    echo \"IPFS node status:\"
    pm2 show $PM2_NAME
'"

if [ $? -eq 0 ]; then
    echo -e "${GREEN}Deployment successful!${NC}"
    echo -e "${GREEN}IPFS node is running at:${NC}"
    echo -e "API: http://$REMOTE_HOST:5001"
    echo -e "Gateway: http://$REMOTE_HOST:8080"
    echo -e "Swarm: /ip4/$REMOTE_HOST/tcp/4001"
else
    echo -e "${RED}Deployment failed!${NC}"
    exit 1
fi
