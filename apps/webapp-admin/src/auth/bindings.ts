import { AuthUnauthorizedError, createAuthHooks } from '@tanstack-aws/auth/tanstack';
import type { QueryClient } from '@tanstack/react-query';
import { createMiddleware, createServerFn } from '@tanstack/react-start';

const readUser = async (query?: { disableCookieCache?: boolean }) => {
  const { readAuthUser } = await import('@tanstack-aws/auth/tanstack/session');
  const { resolveAuth } = await import('./runtime.ts');
  return readAuthUser(resolveAuth, query);
};

/**
 * Compiled at module scope so TanStack Start can turn it into an RPC.
 * Skip the Better Auth cookie cache. Sign-out deletes the database session, and
 * that cache would keep the user signed in for five minutes.
 */
export const getUser = createServerFn({ method: 'GET' }).handler(() =>
  readUser({ disableCookieCache: true }),
);

export const authMiddleware = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const user = await readUser();
  if (!user) {
    throw new AuthUnauthorizedError();
  }
  return next({ context: { user } });
});

export const freshAuthMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const user = await readUser({ disableCookieCache: true });
    if (!user) {
      throw new AuthUnauthorizedError();
    }
    return next({ context: { user } });
  },
);

const hooks = createAuthHooks(getUser);

export const authQueryOptions = hooks.authQueryOptions;

/**
 * Route guards must not reuse a cached user. `ensureQueryData` returns that
 * cache and would send a signed-out visitor back to the admin page.
 */
export const loadAuthUser = (queryClient: QueryClient) =>
  queryClient.fetchQuery(authQueryOptions()).then((user) => user ?? null);
export const useAuth = hooks.useAuth;
export const useAuthSuspense = hooks.useAuthSuspense;

export {
  authGuardDecision,
  guestGuardDecision,
  HOME_PATH,
  SIGN_IN_PATH,
} from '@tanstack-aws/auth/tanstack';
