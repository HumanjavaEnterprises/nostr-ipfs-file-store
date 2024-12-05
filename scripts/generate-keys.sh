#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Default environment
ENVIRONMENT="development"

# Parse command line arguments
while [[ "$#" -gt 0 ]]; do
    case $1 in
        --env) ENVIRONMENT="$2"; shift ;;
        *) echo -e "${RED}Unknown parameter: $1${NC}"; exit 1 ;;
    esac
    shift
done

# Validate environment
if [[ ! "$ENVIRONMENT" =~ ^(development|production)$ ]]; then
    echo -e "${RED}Invalid environment. Must be 'development' or 'production'${NC}"
    exit 1
fi

# Function to generate random hex string
generate_hex() {
    openssl rand -hex 32
}

# Function to convert keys using Node.js script
convert_keys() {
    local private_key=$1
    local env=${2:-development}
    
    if [ -z "$private_key" ]; then
        echo -e "${RED}Error: Private key is required for conversion${NC}"
        exit 1
    fi

    # Convert keys using Node.js script
    node "$PROJECT_ROOT/scripts/convert-keys.js" "$private_key" "$env"
}

# Function to generate default profile image
generate_profile_image() {
    local profile_dir="$1"
    local size=400
    local text="IPFS"
    
    # Check if convert (ImageMagick) is installed
    if ! command -v convert &> /dev/null; then
        echo -e "${RED}ImageMagick is required but not installed.${NC}"
        echo -e "${YELLOW}You can install it using: brew install imagemagick${NC}"
        return 1
    fi
    
    # Generate a simple profile image with gradient background and text
    convert -size ${size}x${size} \
        -define gradient:angle=45 \
        gradient:'#00A86B-#4B0082' \
        -gravity center \
        -pointsize 120 \
        -fill white \
        -font Helvetica-Bold \
        -draw "text 0,0 '${text}'" \
        "$profile_dir/profile.png"
    
    return 0
}

# Function to upload to IPFS
upload_to_ipfs() {
    local file_path="$1"
    local ipfs_api_url="${IPFS_API_URL:-http://localhost:3004}"
    
    # Check if curl is installed
    if ! command -v curl &> /dev/null; then
        echo -e "${RED}curl is required but not installed.${NC}"
        return 1
    fi
    
    # Check if jq is installed
    if ! command -v jq &> /dev/null; then
        echo -e "${RED}jq is required but not installed.${NC}"
        echo -e "${YELLOW}You can install it using: brew install jq${NC}"
        return 1
    fi
    
    # Upload file to IPFS
    local response
    response=$(curl -s -X POST \
        -F "file=@${file_path}" \
        "${ipfs_api_url}/api/v1/files/upload")
    
    # Extract CID from response
    if [ -n "$response" ]; then
        echo "$response" | jq -r '.cid' 2>/dev/null || echo ""
    else
        echo ""
    fi
}

# Function to setup development keys
setup_dev_keys() {
    local keys_dir="$PROJECT_ROOT/.keys"
    mkdir -p "$keys_dir"

    # Generate Nostr keypair
    echo -e "${GREEN}Generating Nostr profile...${NC}"
    local private_key
    private_key=$(generate_hex)
    
    # Convert keys to get npub
    echo -e "${GREEN}Converting keys to Nostr format...${NC}"
    local key_info
    key_info=$(convert_keys "$private_key" "$ENVIRONMENT")
    
    if [ $? -ne 0 ]; then
        echo -e "${RED}Failed to convert keys${NC}"
        exit 1
    fi
    
    # Extract values from key_info JSON
    local public_key
    local npub
    local nsec
    local profile
    public_key=$(echo "$key_info" | jq -r '.publicKey')
    npub=$(echo "$key_info" | jq -r '.npub')
    nsec=$(echo "$key_info" | jq -r '.nsec')
    profile=$(echo "$key_info" | jq -r '.profile')
    
    # Generate profile image
    echo -e "${GREEN}Generating profile image...${NC}"
    if generate_profile_image "$keys_dir"; then
        local ipfs_cid
        echo -e "${GREEN}Uploading profile image to IPFS...${NC}"
        ipfs_cid=$(upload_to_ipfs "$keys_dir/profile.png")
        if [ -n "$ipfs_cid" ]; then
            echo -e "${GREEN}Profile image uploaded to IPFS: $ipfs_cid${NC}"
            # Update profile picture in metadata
            profile=$(echo "$profile" | jq --arg cid "ipfs://$ipfs_cid" '.metadata.picture = $cid')
        else
            echo -e "${YELLOW}Failed to upload profile image to IPFS${NC}"
        fi
    else
        echo -e "${YELLOW}Failed to generate profile image${NC}"
    fi
    
    # Save profile to file
    echo "$profile" > "$keys_dir/nostr_profile.json"

    echo -e "${GREEN}Development keys generated successfully in $keys_dir${NC}"
    echo -e "${GREEN}Public Key (npub): $npub${NC}"
    
    # Clean up
    [ -f "$keys_dir/profile.png" ] && rm "$keys_dir/profile.png"
}

# Function to setup production keys
setup_prod_keys() {
    # Check for .env file
    if [ ! -f "$PROJECT_ROOT/.env" ]; then
        echo -e "${RED}Error: No .env file found${NC}"
        echo -e "${YELLOW}In production, you must configure Supabase credentials in .env before generating keys${NC}"
        exit 1
    fi

    # Source the .env file to get Supabase credentials
    source "$PROJECT_ROOT/.env"

    # Check for Supabase configuration
    if [ -z "$SUPABASE_URL" ] || [ -z "$SUPABASE_KEY" ]; then
        echo -e "${RED}Error: Supabase credentials not found in .env${NC}"
        echo -e "${YELLOW}In production, keys are stored in Supabase. Please add the following to your .env:${NC}"
        echo -e "${YELLOW}SUPABASE_URL=your-project-url${NC}"
        echo -e "${YELLOW}SUPABASE_KEY=your-anon-key${NC}"
        exit 1
    fi

    echo -e "${GREEN}Generating production keys...${NC}"
    
    # Generate keys
    local private_key
    private_key=$(generate_hex)
    
    # Convert keys to get npub
    echo -e "${GREEN}Converting keys to Nostr format...${NC}"
    local key_info
    key_info=$(convert_keys "$private_key" "$ENVIRONMENT")
    
    if [ $? -ne 0 ]; then
        echo -e "${RED}Failed to convert keys${NC}"
        exit 1
    fi
    
    # Extract values from key_info JSON
    local public_key
    local npub
    local nsec
    local profile
    public_key=$(echo "$key_info" | jq -r '.publicKey')
    npub=$(echo "$key_info" | jq -r '.npub')
    nsec=$(echo "$key_info" | jq -r '.nsec')
    profile=$(echo "$key_info" | jq -r '.profile')

    # In production, display but don't save the keys
    echo -e "${YELLOW}Production Keys Generated${NC}"
    echo -e "${RED}IMPORTANT: These keys are only displayed once and NOT saved to any file.${NC}"
    echo -e "${RED}Please store them securely (e.g., in a password manager or secure environment variables)${NC}"
    echo
    echo -e "${YELLOW}Keys to store securely:${NC}"
    echo -e "Private Key (hex): $private_key"
    echo -e "Public Key (hex): $public_key"
    echo -e "Private Key (nsec): $nsec"
    echo -e "Public Key (npub): $npub"
    echo
    echo -e "${YELLOW}Profile that will be stored:${NC}"
    echo "$profile" | jq .

    # Display key backup warning
    display_key_warning

    # Offer seed phrase conversion
    offer_seed_phrase "$nsec"
}

# Function to display key backup warning
display_key_warning() {
  echo -e "\n\033[1;31m⚠️  CRITICAL SECURITY WARNING ⚠️\033[0m"
  echo -e "\033[1;31mYOUR SERVER'S PRIVATE KEYS ARE ABSOLUTELY CRITICAL AND IRREPLACEABLE!\033[0m"
  echo
  echo "These keys:"
  echo "- Represent your server's permanent identity"
  echo "- Control access to all stored files"
  echo "- CANNOT be recovered if lost"
  echo "- If compromised, allow attackers to impersonate your server"
  echo
  echo -e "\033[1;33mBefore continuing, you MUST:\033[0m"
  echo "1. Write down BOTH hex and nsec formats"
  echo "2. Store in AT LEAST TWO secure, offline locations"
  echo "3. Use a password manager's secure notes feature"
  echo "4. Consider a physical backup in a secure location"
  echo
  echo -e "\033[1;31mNEVER:\033[0m"
  echo "- Store keys in cloud services"
  echo "- Share keys over chat or email"
  echo "- Commit keys to version control"
  echo "- Leave keys in easily accessible files"
  echo
  echo -e "\033[1;37mYOU ARE SOLELY RESPONSIBLE FOR SECURING THESE KEYS\033[0m"
  echo
  read -p "Have you securely saved these keys in multiple locations? (yes/no) " confirm
  if [[ "$confirm" != "yes" ]]; then
    echo "Please save your keys securely before continuing."
    exit 1
  fi
}

# Function to offer seed phrase conversion
offer_seed_phrase() {
  local nsec=$1
  echo
  echo -e "${BLUE}Optional: Convert to Seed Phrase${NC}"
  echo "Your private key can be converted to a 24-word seed phrase,"
  echo "which may be easier to write down and store offline."
  echo "This is especially recommended for long-term server deployments."
  echo
  echo "Benefits of seed phrases:"
  echo "- Easier to write down by hand"
  echo "- Less prone to transcription errors"
  echo "- Familiar format (similar to crypto wallets)"
  echo "- Can be split for secure storage"
  echo
  read -p "Would you like to convert your key to a seed phrase? (yes/no) " convert_confirm
  if [[ "$convert_confirm" == "yes" ]]; then
    echo
    echo -e "${YELLOW}Converting to seed phrase...${NC}"
    node scripts/nostr-seed.js --to-seed "$nsec"
    echo
    echo -e "${GREEN}✓ Seed phrase generated${NC}"
    echo "Remember: Store this seed phrase as securely as your private key!"
  fi
}

# Main execution
echo -e "${GREEN}Generating keys for $ENVIRONMENT environment...${NC}"

if [ "$ENVIRONMENT" = "development" ]; then
    setup_dev_keys
else
    setup_prod_keys
fi
