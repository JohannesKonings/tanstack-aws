/**
 * Better Auth CLI config. Regeneration only: `vp -C packages/auth run auth:generate`.
 * This module is not a public export. It does not open a database connection.
 */
import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2';
import { betterAuth } from 'better-auth';
import { authBehavior } from './auth-behavior.ts';

const database = drizzleAdapter({} as never, {
  provider: 'pg',
  schemaName: 'auth',
  transaction: true,
});

export const auth = betterAuth({
  ...authBehavior,
  baseURL: 'http://localhost:3001',
  database,
  secret: 'cli-schema-generation-placeholder-secret',
  socialProviders: {
    github: { clientId: 'cli', clientSecret: 'cli' },
    microsoft: { clientId: 'cli', clientSecret: 'cli', tenantId: 'cli' },
  },
});
