import { describe, expect, it, vi } from 'vite-plus/test';
import {
  authGuardDecision,
  AuthUnauthorizedError,
  forwardSetCookies,
  guestGuardDecision,
  HOME_PATH,
  runAuthMiddleware,
  SIGN_IN_PATH,
} from './guards.ts';

const user = { id: 'user-1', email: 'ada@example.com', name: 'Ada' };

describe('route guards', () => {
  it('sends a signed-out visitor to the sign-in page', () => {
    expect(authGuardDecision(null)).toEqual({ kind: 'redirect', to: SIGN_IN_PATH });
  });

  it('lets a signed-in visitor continue into a protected layout', () => {
    expect(authGuardDecision(user)).toEqual({ kind: 'continue' });
  });

  it('sends a signed-in visitor away from a guest layout', () => {
    expect(guestGuardDecision(user)).toEqual({ kind: 'redirect', to: HOME_PATH });
  });

  it('lets a signed-out visitor stay on a guest layout', () => {
    expect(guestGuardDecision(null)).toEqual({ kind: 'continue' });
  });
});

describe('auth middleware', () => {
  it('rejects a signed-out call and does not continue', async () => {
    const readUser = vi.fn(() => Promise.resolve(null));
    const next = vi.fn(() => Promise.resolve('continued'));

    await expect(runAuthMiddleware({ mode: 'cached', readUser, next })).rejects.toBeInstanceOf(
      AuthUnauthorizedError,
    );
    expect(readUser).toHaveBeenCalledWith(undefined);
    expect(next).not.toHaveBeenCalled();
  });

  it('adds the signed-in user to the next context', async () => {
    const readUser = vi.fn(() => Promise.resolve(user));
    const next = vi.fn((context: { user: typeof user }) => Promise.resolve(context.user.id));

    await expect(runAuthMiddleware({ mode: 'cached', readUser, next })).resolves.toBe('user-1');
    expect(next).toHaveBeenCalledWith({ user });
  });

  it('skips the cookie cache when the caller asks for a fresh session', async () => {
    const readUser = vi.fn(() => Promise.resolve(user));

    await runAuthMiddleware({
      mode: 'fresh',
      readUser,
      next: () => Promise.resolve('ok'),
    });

    expect(readUser).toHaveBeenCalledWith({ disableCookieCache: true });
  });
});

describe('session cookies', () => {
  it('forwards every Set-Cookie header', () => {
    const headers = new Headers();
    headers.append('set-cookie', 'session=one; Path=/');
    headers.append('set-cookie', 'cache=two; Path=/');
    const appended: string[] = [];

    forwardSetCookies(headers, (cookie) => {
      appended.push(cookie);
    });

    expect(appended).toEqual(['session=one; Path=/', 'cache=two; Path=/']);
  });

  it('does nothing when the session response has no headers', () => {
    const append = vi.fn();
    forwardSetCookies(undefined, append);
    expect(append).not.toHaveBeenCalled();
  });
});
