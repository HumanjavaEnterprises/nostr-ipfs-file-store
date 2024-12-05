#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Default paths
CREDENTIALS_DIR="/opt/maiqr/credentials"
CREDENTIALS_FILE="$CREDENTIALS_DIR/.env"

# Validate URL format
validate_url() {
    local url=$1
    if [[ ! "$url" =~ ^https?:// ]]; then
        echo -e "${RED}Error: URL must start with http:// or https://${NC}"
        return 1
    fi
    return 0
}

# Validate key format (basic check for non-empty and no spaces)
validate_key() {
    local key=$1
    local name=$2
    if [[ -z "$key" || "$key" =~ [[:space:]] ]]; then
        echo -e "${RED}Error: $name cannot be empty or contain spaces${NC}"
        return 1
    fi
    return 0
}

# Create credentials directory with restricted permissions
setup_credentials_dir() {
    echo -e "${GREEN}Setting up credentials directory...${NC}"
    if [ -d "$CREDENTIALS_DIR" ]; then
        echo -e "${YELLOW}Credentials directory already exists. Ensuring correct permissions...${NC}"
    else
        sudo mkdir -p "$CREDENTIALS_DIR"
    fi
    sudo chown root:root "$CREDENTIALS_DIR"
    sudo chmod 700 "$CREDENTIALS_DIR"
}

# Store credentials in the secure directory
store_credentials() {
    local supabase_url="$1"
    local supabase_key="$2"
    local nostr_private_key="$3"
    
    # Validate inputs
    validate_url "$supabase_url" || return 1
    validate_key "$supabase_key" "Supabase key" || return 1
    validate_key "$nostr_private_key" "Nostr private key" || return 1
    
    # Backup existing credentials if they exist
    if [ -f "$CREDENTIALS_FILE" ]; then
        local backup_file="${CREDENTIALS_FILE}.backup.$(date +%Y%m%d_%H%M%S)"
        echo -e "${YELLOW}Backing up existing credentials to $backup_file${NC}"
        sudo cp "$CREDENTIALS_FILE" "$backup_file"
        sudo chmod 600 "$backup_file"
    fi
    
    # Create the credentials file
    echo -e "${GREEN}Storing new credentials...${NC}"
    sudo tee "$CREDENTIALS_FILE" > /dev/null << EOF
SUPABASE_URL="$supabase_url"
SUPABASE_KEY="$supabase_key"
NOSTR_PRIVATE_KEY="$nostr_private_key"
EOF
    
    # Set restrictive permissions
    sudo chown root:root "$CREDENTIALS_FILE"
    sudo chmod 600 "$CREDENTIALS_FILE"
    
    echo -e "${GREEN}Credentials stored securely in $CREDENTIALS_FILE${NC}"
    return 0
}

# Function to read credentials
read_credentials() {
    local retries=3
    local attempt=1
    
    while [ $attempt -le $retries ]; do
        echo -e "${YELLOW}Please enter your Supabase credentials (attempt $attempt of $retries):${NC}"
        read -p "Supabase URL: " supabase_url
        read -sp "Supabase Key: " supabase_key
        echo
        read -sp "Nostr Private Key: " nostr_private_key
        echo
        
        if store_credentials "$supabase_url" "$supabase_key" "$nostr_private_key"; then
            return 0
        fi
        
        attempt=$((attempt + 1))
        if [ $attempt -le $retries ]; then
            echo -e "${YELLOW}Please try again...${NC}"
        fi
    done
    
    echo -e "${RED}Failed to store credentials after $retries attempts${NC}"
    return 1
}

# Main execution
main() {
    # Check if running as root or with sudo
    if [ "$EUID" -ne 0 ]; then
        echo -e "${RED}Please run with sudo privileges${NC}"
        exit 1
    fi
    
    setup_credentials_dir
    if ! read_credentials; then
        exit 1
    fi
    
    echo -e "${GREEN}Credentials setup completed successfully${NC}"
}

main "$@"
