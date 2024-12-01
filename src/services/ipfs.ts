import { Helia } from 'helia';
import { UnixFS } from '@helia/unixfs';
import { CID } from 'multiformats/cid';

export class IpfsService {
  private node: Helia;
  private fs: UnixFS;

  constructor(node: Helia, fs: UnixFS) {
    this.node = node;
    this.fs = fs;
  }

  async uploadFile(buffer: Buffer): Promise<string> {
    try {
      const cid = await this.fs.addBytes(buffer);
      return cid.toString();
    } catch (error) {
      console.error('Error uploading to IPFS:', error);
      throw error;
    }
  }

  async getFile(cid: string): Promise<Buffer> {
    try {
      const chunks: Uint8Array[] = [];
      for await (const chunk of this.fs.cat(CID.parse(cid))) {
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      console.error('Error getting file from IPFS:', error);
      throw error;
    }
  }

  async pinFile(cid: string): Promise<boolean> {
    try {
      await this.node.pins.add(CID.parse(cid));
      return true;
    } catch (error) {
      console.error('Error pinning file:', error);
      throw error;
    }
  }

  async unpinFile(cid: string): Promise<boolean> {
    try {
      await this.node.pins.rm(CID.parse(cid));
      return true;
    } catch (error) {
      console.error('Error unpinning file:', error);
      throw error;
    }
  }
}
