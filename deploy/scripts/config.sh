#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Check if IPFS is installed
check_ipfs() {
    if ! command -v ipfs &> /dev/null; then
        echo -e "${RED}IPFS is not installed. Installing...${NC}"
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            brew install ipfs
        else
            # Ubuntu/Debian
            echo -e "${YELLOW}Downloading and installing IPFS...${NC}"
            wget https://dist.ipfs.tech/kubo/v0.22.0/kubo_v0.22.0_linux-amd64.tar.gz
            tar -xvzf kubo_v0.22.0_linux-amd64.tar.gz
            cd kubo
            sudo bash install.sh
            cd ..
            rm -rf kubo kubo_v0.22.0_linux-amd64.tar.gz
        fi
    else
        echo -e "${GREEN}IPFS is already installed${NC}"
    fi
}

# Initialize IPFS if not already initialized
init_ipfs() {
    if [ ! -d "$PROJECT_ROOT/deploy/.ipfs" ]; then
        echo -e "${YELLOW}Initializing IPFS...${NC}"
        mkdir -p "$PROJECT_ROOT/deploy/.ipfs"
        IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs init
    else
        echo -e "${GREEN}IPFS already initialized${NC}"
    fi
}

# Configure IPFS
configure_ipfs() {
    echo -e "${YELLOW}Configuring IPFS...${NC}"
    IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs config Addresses.API "/ip4/0.0.0.0/tcp/5001"
    IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs config Addresses.Gateway "/ip4/0.0.0.0/tcp/8080"
    IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["*"]'
    IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["PUT", "POST", "GET"]'
}

# Start IPFS daemon if not running
start_ipfs() {
    if ! pgrep -x "ipfs" > /dev/null; then
        echo -e "${YELLOW}Starting IPFS daemon...${NC}"
        IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" ipfs daemon --enable-gc &
        sleep 5
    else
        echo -e "${GREEN}IPFS daemon is already running${NC}"
    fi
}

# Setup keys
setup_keys() {
    if [ ! -d "$PROJECT_ROOT/.keys" ]; then
        echo -e "${YELLOW}Setting up server keys...${NC}"
        bash "$SCRIPT_DIR/generate-keys.sh" --env production
    else
        echo -e "${GREEN}Keys already exist${NC}"
    fi
}

# Setup environment
setup_env() {
    if [ ! -f "$PROJECT_ROOT/.env" ]; then
        echo -e "${YELLOW}Creating .env file...${NC}"
        cp "$PROJECT_ROOT/.env.example" "$PROJECT_ROOT/.env"
        echo -e "${YELLOW}Please edit .env file with your configuration${NC}"
    else
        echo -e "${GREEN}Environment file already exists${NC}"
    fi
}

# Check if Redis is installed and running
check_redis() {
    echo -e "${YELLOW}Checking Redis...${NC}"
    if ! command -v redis-cli &> /dev/null; then
        echo -e "${RED}Redis is not installed. Installing...${NC}"
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            brew install redis
            brew services start redis
        else
            # Linux
            sudo apt-get update
            sudo apt-get install -y redis-server
            sudo systemctl start redis-server
        fi
    else
        echo -e "${GREEN}Redis is installed${NC}"
        # Check if Redis is running
        if ! redis-cli ping &> /dev/null; then
            echo -e "${RED}Redis is not running. Starting Redis...${NC}"
            if [[ "$OSTYPE" == "darwin"* ]]; then
                brew services start redis
            else
                sudo systemctl start redis-server
            fi
        else
            echo -e "${GREEN}Redis is running${NC}"
        fi
    fi
}

# Main execution
echo -e "${YELLOW}Setting up IPFS File Store...${NC}"
check_ipfs
check_redis
init_ipfs
configure_ipfs
start_ipfs
setup_keys
setup_env

echo -e "${GREEN}Configuration complete!${NC}"
echo -e "${YELLOW}Next steps:${NC}"
echo "1. Edit .env file with your configuration"
echo "2. Run deploy.sh to deploy the application"
