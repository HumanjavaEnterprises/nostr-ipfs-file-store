const { getPublicKey, getEventHash, signEvent } = require('nostr-tools');

class NostrService {
  constructor() {
    this.relays = process.env.NOSTR_RELAYS ? 
      process.env.NOSTR_RELAYS.split(',') : 
      ['wss://relay.damus.io', 'wss://relay.nostr.band'];
  }

  createProfileMetadata(pubkey, metadata) {
    const event = {
      kind: 0,
      pubkey,
      created_at: Math.floor(Date.now() / 1000),
      tags: [],
      content: JSON.stringify(metadata)
    };

    return event;
  }

  createProfileImage(pubkey, imageUrl) {
    const metadata = {
      picture: imageUrl
    };

    return this.createProfileMetadata(pubkey, metadata);
  }

  async verifySignature(event) {
    try {
      const hash = getEventHash(event);
      return event.id === hash;
    } catch (error) {
      console.error('Error verifying signature:', error);
      return false;
    }
  }

  // Helper method to validate a Nostr event
  validateEvent(event) {
    if (!event.pubkey || !event.created_at || !event.kind) {
      return false;
    }
    return true;
  }
}

module.exports = { NostrService };
