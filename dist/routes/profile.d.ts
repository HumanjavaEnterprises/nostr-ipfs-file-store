import { IPFSService } from '../services/ipfs.js';
import { NostrService } from '../services/nostr.js';
export declare const profileRoutes: (ipfsService: IPFSService, nostrService: NostrService) => import("express-serve-static-core").Router;
