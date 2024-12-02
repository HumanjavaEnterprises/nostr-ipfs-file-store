export default {
  apps: [{
    name: 'ipfs.noster-file-store',
    script: './dist/server.js',
    watch: false,
    env: {
      NODE_ENV: 'development',
    }
  }]
}
