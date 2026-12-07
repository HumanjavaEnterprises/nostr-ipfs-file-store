import { z } from 'zod';
export declare const metadataSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    about: z.ZodOptional<z.ZodString>;
    picture: z.ZodOptional<z.ZodString>;
    banner: z.ZodOptional<z.ZodString>;
    website: z.ZodOptional<z.ZodString>;
    nip05: z.ZodOptional<z.ZodString>;
    lud16: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const updateRequestSchema: z.ZodObject<{
    pubkey: z.ZodString;
    metadata: z.ZodObject<{
        name: z.ZodOptional<z.ZodString>;
        about: z.ZodOptional<z.ZodString>;
        picture: z.ZodOptional<z.ZodString>;
        banner: z.ZodOptional<z.ZodString>;
        website: z.ZodOptional<z.ZodString>;
        nip05: z.ZodOptional<z.ZodString>;
        lud16: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>;
}, z.core.$strip>;
export type Metadata = z.infer<typeof metadataSchema>;
export type UpdateRequest = z.infer<typeof updateRequestSchema>;
