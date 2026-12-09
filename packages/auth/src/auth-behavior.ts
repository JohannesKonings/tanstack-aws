import { tanstackStartCookies } from 'better-auth/tanstack-start';

/** Five minutes. Matches the cove pattern and the cookie-cache docs. */
export const AUTH_COOKIE_CACHE_MAX_AGE_SECONDS = 5 * 60;

/**
 * Shared Better Auth options for the runtime factory and the schema CLI.
 * The CLI must not import the generated schema, so database setup stays outside this object.
 */
export const authBehavior = {
  advanced: {
    database: {
      joins: true,
    },
  },
  emailAndPassword: {
    enabled: false,
  },
  plugins: [tanstackStartCookies()],
  session: {
    cookieCache: {
      enabled: true,
      maxAge: AUTH_COOKIE_CACHE_MAX_AGE_SECONDS,
    },
  },
  telemetry: {
    enabled: false,
  },
};
