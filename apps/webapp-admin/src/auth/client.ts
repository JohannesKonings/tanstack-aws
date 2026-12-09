import { createAuthClient } from 'better-auth/react';

/** Same-origin client. OAuth redirects go through the admin distribution. */
export const authClient = createAuthClient();
