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
export declare const defaultRateLimits: RateLimitOptions;
export declare const isUploadRequest: (req: Request) => boolean;
export declare const isDownloadRequest: (req: Request) => boolean;
