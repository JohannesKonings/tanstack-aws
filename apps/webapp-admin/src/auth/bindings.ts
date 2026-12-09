import { AuthUnauthorizedError, createAuthHooks } from '@tanstack-aws/auth/tanstack';
import { createMiddleware, createServerFn } from '@tanstack/react-start';

const readUser = async (query?: { disableCookieCache?: boolean }) => {
  const { readAuthUser } = await import('@tanstack-aws/auth/tanstack/session');
  const { resolveAuth } = await import('./runtime.ts');
  return readAuthUser(resolveAuth, query);
};

/** Compiled at module scope so TanStack Start can turn it into an RPC. */
export const getUser = createServerFn({ method: 'GET' }).handler(() => readUser());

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
export const useAuth = hooks.useAuth;
export const useAuthSuspense = hooks.useAuthSuspense;

export {
  authGuardDecision,
  guestGuardDecision,
  HOME_PATH,
  SIGN_IN_PATH,
} from '@tanstack-aws/auth/tanstack';
