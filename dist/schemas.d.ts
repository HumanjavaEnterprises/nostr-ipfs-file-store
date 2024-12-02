import { z } from 'zod';
export declare const metadataSchema: z.ZodEffects<z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    about: z.ZodOptional<z.ZodString>;
    picture: z.ZodOptional<z.ZodString>;
    banner: z.ZodOptional<z.ZodString>;
    website: z.ZodOptional<z.ZodString>;
    nip05: z.ZodOptional<z.ZodString>;
    lud16: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    name?: string | undefined;
    about?: string | undefined;
    picture?: string | undefined;
    banner?: string | undefined;
    website?: string | undefined;
    nip05?: string | undefined;
    lud16?: string | undefined;
}, {
    name?: string | undefined;
    about?: string | undefined;
    picture?: string | undefined;
    banner?: string | undefined;
    website?: string | undefined;
    nip05?: string | undefined;
    lud16?: string | undefined;
}>, {
    name?: string | undefined;
    about?: string | undefined;
    picture?: string | undefined;
    banner?: string | undefined;
    website?: string | undefined;
    nip05?: string | undefined;
    lud16?: string | undefined;
}, {
    name?: string | undefined;
    about?: string | undefined;
    picture?: string | undefined;
    banner?: string | undefined;
    website?: string | undefined;
    nip05?: string | undefined;
    lud16?: string | undefined;
}>;
export declare const updateRequestSchema: z.ZodObject<{
    nsec: z.ZodEffects<z.ZodString, string, string>;
    metadata: z.ZodEffects<z.ZodObject<{
        name: z.ZodOptional<z.ZodString>;
        about: z.ZodOptional<z.ZodString>;
        picture: z.ZodOptional<z.ZodString>;
        banner: z.ZodOptional<z.ZodString>;
        website: z.ZodOptional<z.ZodString>;
        nip05: z.ZodOptional<z.ZodString>;
        lud16: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    }, {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    }>, {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    }, {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    nsec: string;
    metadata: {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    };
}, {
    nsec: string;
    metadata: {
        name?: string | undefined;
        about?: string | undefined;
        picture?: string | undefined;
        banner?: string | undefined;
        website?: string | undefined;
        nip05?: string | undefined;
        lud16?: string | undefined;
    };
}>;
export type Metadata = z.infer<typeof metadataSchema>;
export type UpdateRequest = z.infer<typeof updateRequestSchema>;
