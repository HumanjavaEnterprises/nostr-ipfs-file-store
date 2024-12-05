declare const router: import("express-serve-static-core").Router;
declare global {
    namespace Express {
        interface Request {
            nostrPubkey?: string;
        }
    }
}
export default router;
