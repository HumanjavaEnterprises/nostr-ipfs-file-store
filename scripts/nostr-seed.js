#!/usr/bin/env node

import bip39 from 'bip39';
import { nip19 } from 'nostr-crypto-utils';

const USAGE = `
Nostr Key <-> Seed Phrase Converter

Usage:
  Convert nsec to seed phrase:
    node nostr-seed.js --to-seed nsec1...
  
  Convert seed phrase to nsec:
    node nostr-seed.js --to-nsec "word1 word2 ... word24"

Example:
    node nostr-seed.js --to-seed nsec1xxxxxxxxxx
    node nostr-seed.js --to-nsec "abandon ability able about above absent absorb abstract absurd abuse access accident"
`;

const convertNsecToSeed = (nsec) => {
  try {
    // Decode nsec to get hex private key
    const { data: privateKeyHex } = nip19.decode(nsec);
    
    // Convert hex to buffer
    const privateKeyBuffer = Buffer.from(privateKeyHex, 'hex');
    
    // Generate mnemonic from the private key bytes
    const mnemonic = bip39.entropyToMnemonic(privateKeyBuffer);
    
    return {
      mnemonic,
      originalNsec: nsec,
      privateKeyHex
    };
  } catch (error) {
    console.error('Error converting nsec to seed phrase:', error.message);
    process.exit(1);
  }
};

const convertSeedToNsec = (mnemonic) => {
  try {
    // Validate the mnemonic
    if (!bip39.validateMnemonic(mnemonic)) {
      throw new Error('Invalid mnemonic phrase');
    }
    
    // Convert mnemonic back to entropy (private key bytes)
    const privateKeyBuffer = Buffer.from(bip39.mnemonicToEntropy(mnemonic), 'hex');
    
    // Convert to hex
    const privateKeyHex = privateKeyBuffer.toString('hex');
    
    // Convert to nsec
    const nsec = nip19.nsecEncode(privateKeyHex);
    
    return {
      nsec,
      privateKeyHex,
      originalMnemonic: mnemonic
    };
  } catch (error) {
    console.error('Error converting seed phrase to nsec:', error.message);
    process.exit(1);
  }
};

const main = () => {
  const args = process.argv.slice(2);
  
  if (args.length !== 2) {
    console.log(USAGE);
    process.exit(1);
  }

  const [mode, input] = args;

  switch (mode) {
    case '--to-seed': {
      const result = convertNsecToSeed(input);
      console.log('\nNsec to Seed Phrase Conversion:');
      console.log('--------------------------------');
      console.log('Original nsec:', result.originalNsec);
      console.log('\nSeed Phrase (24 words):');
      console.log(result.mnemonic);
      console.log('\nPrivate Key (hex):');
      console.log(result.privateKeyHex);
      break;
    }
    
    case '--to-nsec': {
      const result = convertSeedToNsec(input);
      console.log('\nSeed Phrase to Nsec Conversion:');
      console.log('--------------------------------');
      console.log('Original seed phrase:');
      console.log(result.originalMnemonic);
      console.log('\nNsec:');
      console.log(result.nsec);
      console.log('\nPrivate Key (hex):');
      console.log(result.privateKeyHex);
      break;
    }
    
    default:
      console.log(USAGE);
      process.exit(1);
  }
};

main();
