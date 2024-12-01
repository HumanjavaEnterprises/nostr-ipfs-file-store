const express = require('express');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });

function profileRoutes(ipfsService, nostrService) {
  const router = express.Router();

  // Upload profile image
  router.post('/image', upload.single('image'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided' });
      }

      const pubkey = req.headers['x-nostr-pubkey'];
      if (!pubkey) {
        return res.status(400).json({ error: 'No pubkey provided' });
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
      res.status(500).json({ error: 'Failed to process image' });
    }
  });

  // Get profile image
  router.get('/image/:cid', async (req, res) => {
    try {
      const { cid } = req.params;
      const imageBuffer = await ipfsService.getFile(cid);
      
      // Set appropriate content type
      res.setHeader('Content-Type', 'image/jpeg');
      res.send(imageBuffer);
    } catch (error) {
      console.error('Error getting profile image:', error);
      res.status(500).json({ error: 'Failed to get image' });
    }
  });

  // Update profile metadata
  router.post('/metadata', express.json(), async (req, res) => {
    try {
      const { pubkey, metadata, signature } = req.body;

      if (!pubkey || !metadata) {
        return res.status(400).json({ error: 'Missing required fields' });
      }

      // Create Nostr event
      const event = nostrService.createProfileMetadata(pubkey, metadata);

      // Verify if provided
      if (signature) {
        const isValid = await nostrService.verifySignature(event);
        if (!isValid) {
          return res.status(400).json({ error: 'Invalid signature' });
        }
      }

      res.json({
        success: true,
        event
      });
    } catch (error) {
      console.error('Error updating profile metadata:', error);
      res.status(500).json({ error: 'Failed to update profile' });
    }
  });

  return router;
}

module.exports = { profileRoutes };
