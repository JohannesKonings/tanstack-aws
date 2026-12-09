import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2';
import { betterAuth } from 'better-auth';
import { authBehavior } from './auth-behavior.ts';
import * as schema from './schema.ts';

const MIN_SECRET_LENGTH = 32;

export type AuthDatabase = Parameters<typeof drizzleAdapter>[0];

export type OAuthClient = {
  clientId: string;
  clientSecret: string;
};

export type CreateAuthConfig = {
  /** Drizzle client the app already opened. This package does not construct one. */
  db: AuthDatabase;
  secret: string;
  baseURL: string;
  providers: {
    github: OAuthClient;
    microsoft: OAuthClient & { tenantId: string };
  };
};

export type Auth = ReturnType<typeof createAuth>;

const requireText = (value: string, label: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${label} is missing`);
  }
  return trimmed;
};

/**
 * Better Auth for a TanStack Start server.
 * Callers inject the Drizzle database. Schema `auth` is generated and committed.
 */
export const createAuth = (config: CreateAuthConfig) => {
  const secret = requireText(config.secret, 'Auth secret');
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`Auth secret must be at least ${MIN_SECRET_LENGTH.toString()} characters`);
  }

  const baseURL = requireText(config.baseURL, 'Auth base URL').replace(/\/$/, '');
  const githubClientId = requireText(config.providers.github.clientId, 'GitHub client id');
  const githubClientSecret = requireText(
    config.providers.github.clientSecret,
    'GitHub client secret',
  );
  const microsoftClientId = requireText(config.providers.microsoft.clientId, 'Microsoft client id');
  const microsoftClientSecret = requireText(
    config.providers.microsoft.clientSecret,
    'Microsoft client secret',
  );
  const microsoftTenantId = requireText(config.providers.microsoft.tenantId, 'Microsoft tenant id');

  return betterAuth({
    ...authBehavior,
    baseURL,
    secret,
    database: drizzleAdapter(config.db, {
      provider: 'pg',
      schema,
      schemaName: 'auth',
      transaction: true,
    }),
    socialProviders: {
      github: {
        clientId: githubClientId,
        clientSecret: githubClientSecret,
      },
      microsoft: {
        clientId: microsoftClientId,
        clientSecret: microsoftClientSecret,
        tenantId: microsoftTenantId,
      },
    },
  });
};
