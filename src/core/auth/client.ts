import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/** Browser side of the auth library. Its endpoints carry the rate limits, so forms call them directly. */
export const authClient = createAuthClient({ plugins: [twoFactorClient()] });
