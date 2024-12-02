import { z } from 'zod';

// Regular expressions for validation
const URL_REGEX = /^https?:\/\/.+/i;
const NIP05_REGEX = /^[^@]+@[^@]+\.[^@]+$/;
const LIGHTNING_ADDRESS_REGEX = /^(lnurl|lud16|lightning):.+/i;

// Schema for profile metadata
export const metadataSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  about: z.string().max(500).optional(),
  picture: z.string().regex(URL_REGEX, 'Invalid URL format').optional(),
  banner: z.string().regex(URL_REGEX, 'Invalid URL format').optional(),
  website: z.string().regex(URL_REGEX, 'Invalid URL format').optional(),
  nip05: z.string().regex(NIP05_REGEX, 'Invalid NIP-05 format').optional(),
  lud16: z.string().regex(LIGHTNING_ADDRESS_REGEX, 'Invalid Lightning address format').optional(),
}).refine((data) => {
  // Ensure at least one field is present
  return Object.keys(data).length > 0;
}, {
  message: "At least one profile field must be provided"
});

// Schema for update request
export const updateRequestSchema = z.object({
  nsec: z.string()
    .min(1, 'nsec is required')
    .refine((val) => val.startsWith('nsec'), 'Invalid nsec format'),
  metadata: metadataSchema
});

// Types
export type Metadata = z.infer<typeof metadataSchema>;
export type UpdateRequest = z.infer<typeof updateRequestSchema>;
