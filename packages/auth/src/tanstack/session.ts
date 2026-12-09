import { appendResponseHeader, getRequest } from '@tanstack/react-start/server';
import type { Auth } from '../create-auth.ts';
import { type AuthUser, forwardSetCookies, type SessionQuery } from '../guards.ts';

type ResolveAuth = (request: Request) => Auth | Promise<Auth>;

/**
 * Reads the session for the current request and forwards refreshed cookies.
 * Import this only from a server function handler. The `./tanstack` entry stays free of it
 * so a client route can import the hooks without pulling in the server runtime.
 */
export const readAuthUser = async (
  resolveAuth: ResolveAuth,
  query?: SessionQuery,
): Promise<AuthUser | null> => {
  const request = getRequest();
  const auth = await resolveAuth(request);
  const session = await auth.api.getSession({
    headers: request.headers,
    query,
    returnHeaders: true,
  });
  forwardSetCookies(session.headers, (cookie) => {
    appendResponseHeader('Set-Cookie', cookie);
  });
  const user = session.response?.user;
  if (!user) {
    return null;
  }
  return { email: user.email, id: user.id, name: user.name };
};
