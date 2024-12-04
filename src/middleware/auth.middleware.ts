import { Request, Response, NextFunction } from 'express';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

interface TrustedNpubs {
    allowed: string[];
    banned: string[];
}

export class AuthMiddleware {
    private static instance: AuthMiddleware;
    private trustedNpubs: TrustedNpubs | null = null;
    private lastFileCheck: number = 0;
    private readonly FILE_CHECK_INTERVAL = 60000; // 1 minute

    private constructor() {
        this.loadTrustedNpubs();
    }

    public static getInstance(): AuthMiddleware {
        if (!AuthMiddleware.instance) {
            AuthMiddleware.instance = new AuthMiddleware();
        }
        return AuthMiddleware.instance;
    }

    private loadTrustedNpubs(): void {
        try {
            const filePath = path.join(process.cwd(), '.keys', 'trusted_npubs.json');
            const fileContent = fs.readFileSync(filePath, 'utf8');
            this.trustedNpubs = JSON.parse(fileContent)[0];
            this.lastFileCheck = Date.now();
        } catch (error) {
            console.error('Error loading trusted npubs:', error);
            this.trustedNpubs = { allowed: [], banned: [] };
        }
    }

    private async checkMaiqrAPI(npub: string): Promise<boolean> {
        try {
            const response = await axios.get(`${process.env.MAIQR_API_URL}/auth/verify/${npub}`, {
                headers: {
                    'Authorization': `Bearer ${process.env.MAIQR_API_KEY}`
                },
                timeout: 5000 // 5 second timeout
            });
            return response.data.verified === true;
        } catch (error) {
            console.warn('Failed to verify with Maiqr API, falling back to local verification');
            return false;
        }
    }

    private checkLocalAuth(npub: string): boolean {
        // Reload trusted npubs if it's been more than FILE_CHECK_INTERVAL
        if (Date.now() - this.lastFileCheck > this.FILE_CHECK_INTERVAL) {
            this.loadTrustedNpubs();
        }

        if (!this.trustedNpubs) return false;

        // Check if npub is banned
        if (this.trustedNpubs.banned.includes(npub)) {
            return false;
        }

        // If allowed list is empty, allow all non-banned npubs
        if (this.trustedNpubs.allowed.length === 0) {
            return true;
        }

        // Otherwise, check if npub is in allowed list
        return this.trustedNpubs.allowed.includes(npub);
    }

    public async authorize(req: Request, res: Response, next: NextFunction): Promise<void> {
        const npub = req.headers['x-nostr-pubkey'] as string;

        if (!npub) {
            res.status(401).json({ error: 'No Nostr public key provided' });
            return;
        }

        try {
            // First try Maiqr API
            const apiVerified = await this.checkMaiqrAPI(npub);
            if (apiVerified) {
                next();
                return;
            }

            // Fall back to local verification
            const localVerified = this.checkLocalAuth(npub);
            if (localVerified) {
                next();
                return;
            }

            res.status(403).json({ error: 'Unauthorized' });
        } catch (error) {
            console.error('Authorization error:', error);
            res.status(500).json({ error: 'Internal server error during authorization' });
        }
    }
}
