export const SIGN_IN_PATH = '/sign-in';
export const HOME_PATH = '/';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

export type GuardDecision =
  | { kind: 'continue' }
  | { kind: 'redirect'; to: typeof SIGN_IN_PATH | typeof HOME_PATH };

/** Signed-out visitors leave a protected layout for the sign-in page. */
export const authGuardDecision = (user: AuthUser | null): GuardDecision => {
  if (!user) {
    return { kind: 'redirect', to: SIGN_IN_PATH };
  }
  return { kind: 'continue' };
};

/** Signed-in visitors leave a guest layout for the home page. */
export const guestGuardDecision = (user: AuthUser | null): GuardDecision => {
  if (user) {
    return { kind: 'redirect', to: HOME_PATH };
  }
  return { kind: 'continue' };
};

export class AuthUnauthorizedError extends Error {
  readonly status = 401;

  constructor() {
    super('Unauthorized');
    this.name = 'AuthUnauthorizedError';
  }
}

export type SessionQuery = {
  disableCookieCache?: boolean;
};

export type AuthMiddlewareMode = 'cached' | 'fresh';

export const sessionQueryFor = (mode: AuthMiddlewareMode): SessionQuery | undefined =>
  mode === 'fresh' ? { disableCookieCache: true } : undefined;

/**
 * Server-function auth check. Cached mode follows the 5-minute cookie cache.
 * Fresh mode asks the session reader to skip that cache.
 */
export const runAuthMiddleware = async <TUser extends AuthUser, TResult>(options: {
  mode: AuthMiddlewareMode;
  readUser: (query?: SessionQuery) => Promise<TUser | null>;
  next: (context: { user: TUser }) => TResult | Promise<TResult>;
}): Promise<TResult> => {
  const user = await options.readUser(sessionQueryFor(options.mode));
  if (!user) {
    throw new AuthUnauthorizedError();
  }
  return options.next({ user });
};

/** Copy Better Auth's Set-Cookie list onto the Start response. */
export const forwardSetCookies = (
  headers: Headers | null | undefined,
  append: (cookie: string) => void,
): void => {
  if (!headers) {
    return;
  }
  for (const cookie of headers.getSetCookie()) {
    append(cookie);
  }
};
