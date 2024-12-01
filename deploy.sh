#!/bin/bash

# Configuration
REMOTE_USER="root"
REMOTE_HOST="your-digitalocean-ip"
REMOTE_DIR="/root/ipfs-profile-store"
PM2_NAME="ipfs-profile-store"

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}Deploying IPFS Profile Store to DigitalOcean...${NC}"

# Ensure the remote directory exists
ssh $REMOTE_USER@$REMOTE_HOST "mkdir -p $REMOTE_DIR"

# Copy files to the server
echo -e "${GREEN}Copying files...${NC}"
rsync -azP --exclude 'node_modules' \
           --exclude '.git' \
           --exclude 'data' \
           --exclude '.env' \
           ./ $REMOTE_USER@$REMOTE_HOST:$REMOTE_DIR/

# Install dependencies and restart PM2
echo -e "${GREEN}Installing dependencies and restarting service...${NC}"
ssh $REMOTE_USER@$REMOTE_HOST "cd $REMOTE_DIR && \
    npm install && \
    if pm2 list | grep -q \"$PM2_NAME\"; then \
        pm2 reload $PM2_NAME; \
    else \
        pm2 start ecosystem.config.js; \
    fi && \
    pm2 save"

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
