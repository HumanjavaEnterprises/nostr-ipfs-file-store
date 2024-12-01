class IpfsService {
  constructor(node, fs) {
    this.node = node;
    this.fs = fs;
  }

  async uploadFile(buffer) {
    try {
      const cid = await this.fs.addBytes(buffer);
      return cid.toString();
    } catch (error) {
      console.error('Error uploading to IPFS:', error);
      throw error;
    }
  }

  async getFile(cid) {
    try {
      const chunks = [];
      for await (const chunk of this.fs.cat(cid)) {
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      console.error('Error getting file from IPFS:', error);
      throw error;
    }
  }

  async pinFile(cid) {
    try {
      await this.node.pins.add(cid);
      return true;
    } catch (error) {
      console.error('Error pinning file:', error);
      throw error;
    }
  }

  async unpinFile(cid) {
    try {
      await this.node.pins.rm(cid);
      return true;
    } catch (error) {
      console.error('Error unpinning file:', error);
      throw error;
    }
  }
}

module.exports = { IpfsService };
