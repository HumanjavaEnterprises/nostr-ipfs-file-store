#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if IPFS is installed
check_ipfs() {
    if ! command -v ipfs &> /dev/null; then
        echo -e "${RED}IPFS is not installed. Installing...${NC}"
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            brew install ipfs
        else
            # Linux
            wget https://dist.ipfs.tech/kubo/v0.32.1/kubo_v0.32.1_linux-amd64.tar.gz
            tar -xvzf kubo_v0.32.1_linux-amd64.tar.gz
            cd kubo
            sudo bash install.sh
            cd ..
            rm -rf kubo kubo_v0.32.1_linux-amd64.tar.gz
        fi
    else
        echo -e "${GREEN}IPFS is already installed${NC}"
    fi
}

# Initialize IPFS if not already initialized
init_ipfs() {
    if [ ! -d ~/.ipfs ]; then
        echo -e "${YELLOW}Initializing IPFS...${NC}"
        ipfs init
    else
        echo -e "${GREEN}IPFS is already initialized${NC}"
    fi
}

# Configure IPFS
configure_ipfs() {
    echo -e "${YELLOW}Configuring IPFS...${NC}"
    
    # Set API address to allow connections from any interface
    ipfs config Addresses.API "/ip4/0.0.0.0/tcp/5001"
    
    # Set Gateway address
    ipfs config Addresses.Gateway "/ip4/0.0.0.0/tcp/8080"
    
    # Configure CORS
    ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["*"]'
    ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["PUT", "POST", "GET"]'
    
    # Set garbage collection
    ipfs config --json Datastore.GCPeriod '"1h"'
    
    # Set storage max
    ipfs config --json Datastore.StorageMax '"10GB"'
    
    echo -e "${GREEN}IPFS configuration complete${NC}"
}

# Start IPFS daemon if not running
start_ipfs() {
    if ! pgrep -x "ipfs" > /dev/null; then
        echo -e "${YELLOW}Starting IPFS daemon...${NC}"
        ipfs daemon --enable-gc &
        sleep 5
        echo -e "${GREEN}IPFS daemon started${NC}"
    else
        echo -e "${GREEN}IPFS daemon is already running${NC}"
    fi
}

# Main execution
echo -e "${YELLOW}Setting up IPFS...${NC}"
check_ipfs
init_ipfs
configure_ipfs
start_ipfs
