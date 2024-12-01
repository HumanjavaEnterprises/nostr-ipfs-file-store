import express, { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { IpfsService } from '../services/ipfs';
import { NostrService } from '../services/nostr';

const upload = multer({ storage: multer.memoryStorage() });

// Extend Request type to include file from multer
interface FileRequest extends Request {
  file?: Express.Multer.File;
}

export function profileRoutes(ipfsService: IpfsService, nostrService: NostrService): Router {
  const router = Router();

  // Upload profile image
  router.post('/image', upload.single('image'), async (req: FileRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided' });
        return;
      }

      const pubkey = req.headers['x-nostr-pubkey'] as string;
      if (!pubkey) {
        res.status(400).json({ error: 'No pubkey provided' });
        return;
      }

      // Upload to IPFS
      const cid = await ipfsService.uploadFile(req.file.buffer);
      
      // Pin the file
      await ipfsService.pinFile(cid);

      // Create IPFS URL
      const ipfsUrl = `ipfs://${cid}`;

      // Create Nostr event for profile update
      const event = nostrService.createProfileImage(pubkey, ipfsUrl);

      res.json({
        success: true,
        cid,
        ipfsUrl,
        event
      });
    } catch (error) {
      console.error('Error handling profile image:', error);
      next(error);
    }
  });

  // Get profile image
  router.get('/image/:cid', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { cid } = req.params;
      const imageBuffer = await ipfsService.getFile(cid);
      
      // Set appropriate content type
      res.setHeader('Content-Type', 'image/jpeg');
      res.send(imageBuffer);
    } catch (error) {
      console.error('Error retrieving image:', error);
      next(error);
    }
  });

  // Update profile metadata
  router.post('/metadata', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const pubkey = req.headers['x-nostr-pubkey'] as string;
      if (!pubkey) {
        res.status(400).json({ error: 'No pubkey provided' });
        return;
      }

      const metadata = req.body;
      const event = nostrService.createProfileMetadata(pubkey, metadata);

      res.json({
        success: true,
        event
      });
    } catch (error) {
      console.error('Error updating profile metadata:', error);
      next(error);
    }
  });

  return router;
}
