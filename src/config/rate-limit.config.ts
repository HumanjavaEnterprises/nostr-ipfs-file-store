import { Request } from 'express';

export interface RateLimitOptions {
  upload: {
    windowMs: number;
    max: number;
  };
  download: {
    windowMs: number;
    max: number;
  };
  api: {
    windowMs: number;
    max: number;
  };
}

// Default rate limit configuration
export const defaultRateLimits: RateLimitOptions = {
  upload: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10                   // 10 uploads per 15 minutes
  },
  download: {
    windowMs: 60 * 1000,      // 1 minute
    max: 30                   // 30 downloads per minute
  },
  api: {
    windowMs: 60 * 1000,      // 1 minute
    max: 100                  // 100 API calls per minute
  }
};

// Helper to check if request is an upload
export const isUploadRequest = (req: Request): boolean => {
  return req.method === 'POST' && req.path.includes('/api/profile/image');
};

// Helper to check if request is a download
export const isDownloadRequest = (req: Request): boolean => {
  return req.method === 'GET' && (
    req.path.includes('/ipfs/') || 
    req.path.includes('/api/profile/image/')
  );
};
