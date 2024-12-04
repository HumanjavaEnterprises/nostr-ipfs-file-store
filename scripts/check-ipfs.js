const fetch = require('node-fetch');

async function checkIPFSConnection() {
    const ipfsUrl = process.env.IPFS_API || 'http://localhost:5001/api/v0';
    
    try {
        const response = await fetch(`${ipfsUrl}/version`);
        if (response.ok) {
            const version = await response.json();
            console.log('✅ IPFS node is running:', version);
            return true;
        } else {
            console.error('❌ IPFS node is not responding properly');
            return false;
        }
    } catch (error) {
        console.error('❌ Failed to connect to IPFS node:', error.message);
        return false;
    }
}

async function checkServiceHealth() {
    const serviceUrl = process.env.SERVICE_URL || 'http://localhost:3000';
    
    try {
        const response = await fetch(`${serviceUrl}/api/health`);
        if (response.ok) {
            const health = await response.json();
            console.log('✅ Service is healthy:', health);
            return true;
        } else {
            console.error('❌ Service health check failed');
            return false;
        }
    } catch (error) {
        console.error('❌ Failed to check service health:', error.message);
        return false;
    }
}

async function main() {
    console.log('Checking IPFS File Store connections...\n');
    
    const ipfsOk = await checkIPFSConnection();
    const serviceOk = await checkServiceHealth();
    
    console.log('\nStatus Summary:');
    console.log('-------------');
    console.log(`IPFS Node: ${ipfsOk ? '✅ Connected' : '❌ Not Connected'}`);
    console.log(`Service: ${serviceOk ? '✅ Healthy' : '❌ Unhealthy'}`);
    
    if (!ipfsOk || !serviceOk) {
        process.exit(1);
    }
}

main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
