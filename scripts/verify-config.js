#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const http = require('http');
const { execSync } = require('child_process');

const REQUIRED_ENV_VARS = [
  'NODE_ENV',
  'PORT',
  'IPFS_API_URL',
  'REDIS_URL'
];

const REQUIRED_DIRS = [
  '/var/log/ipfs-store',
  '/opt/ipfs-store',
  '/opt/backups/ipfs-store'
];

const REQUIRED_FILES = [
  '/etc/systemd/system/ipfs-store.service',
  '/etc/nginx/sites-available/ipfs-store.conf'
];

async function main() {
  console.log('🔍 Verifying configuration...\n');
  
  // Check environment variables
  console.log('Checking environment variables...');
  const missingEnvVars = REQUIRED_ENV_VARS.filter(v => !process.env[v]);
  if (missingEnvVars.length > 0) {
    console.error('❌ Missing environment variables:', missingEnvVars.join(', '));
    process.exit(1);
  }
  console.log('✅ Environment variables OK\n');

  // Check directories
  console.log('Checking required directories...');
  for (const dir of REQUIRED_DIRS) {
    try {
      fs.accessSync(dir);
      const stats = fs.statSync(dir);
      if (!stats.isDirectory()) {
        throw new Error(`${dir} is not a directory`);
      }
      console.log(`✅ ${dir} exists and is accessible`);
    } catch (error) {
      console.error(`❌ Directory check failed for ${dir}:`, error.message);
      process.exit(1);
    }
  }
  console.log('');

  // Check files
  console.log('Checking required files...');
  for (const file of REQUIRED_FILES) {
    try {
      fs.accessSync(file);
      console.log(`✅ ${file} exists and is accessible`);
    } catch (error) {
      console.error(`❌ File check failed for ${file}:`, error.message);
      process.exit(1);
    }
  }
  console.log('');

  // Check systemd service
  console.log('Checking systemd service...');
  try {
    execSync('systemctl is-active ipfs-store.service');
    console.log('✅ ipfs-store.service is active');
  } catch (error) {
    console.error('❌ ipfs-store.service is not active');
    process.exit(1);
  }
  console.log('');

  // Check IPFS connection
  console.log('Checking IPFS connection...');
  try {
    const ipfsUrl = process.env.IPFS_API_URL || 'http://localhost:5001';
    const response = await fetch(`${ipfsUrl}/api/v0/version`);
    if (!response.ok) {
      throw new Error(`IPFS check failed: ${response.statusText}`);
    }
    console.log('✅ IPFS connection OK');
  } catch (error) {
    console.error('❌ IPFS connection failed:', error.message);
    process.exit(1);
  }
  console.log('');

  // Check Redis connection
  console.log('Checking Redis connection...');
  try {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    const redis = require('redis').createClient({ url: redisUrl });
    await redis.connect();
    await redis.ping();
    await redis.quit();
    console.log('✅ Redis connection OK');
  } catch (error) {
    console.error('❌ Redis connection failed:', error.message);
    process.exit(1);
  }
  console.log('');

  console.log('🎉 All checks passed successfully!');
}

main().catch(error => {
  console.error('Verification failed:', error);
  process.exit(1);
});
