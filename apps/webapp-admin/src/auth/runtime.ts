import { getSecret } from '@aws-lambda-powertools/parameters/secrets';
import { createStageDatabaseClient, readAuroraSettings } from '@tanstack-aws/aurora';
import { authRelations } from '@tanstack-aws/auth/schema';
import { createAuth } from '@tanstack-aws/auth/server';
import { drizzle } from 'drizzle-orm/aws-data-api/pg';
import { resolveAuthBaseUrl } from './base-url.ts';

type StageDatabase = ReturnType<typeof drizzle>;
type AuthInstance = ReturnType<typeof createAuth>;

/** Env var that points at the admin auth secret. Local dev leaves it unset. */
export const ADMIN_AUTH_SECRET_ARN_ENV = 'ADMIN_AUTH_SECRET_ARN';

/**
 * Powertools keeps the fetched JSON for this long, then calls GetSecretValue again.
 * Five minutes is long enough to avoid a Secrets Manager read on every request,
 * and short enough that a pasted secret is used without a redeploy.
 */
export const ADMIN_AUTH_SECRET_MAX_AGE_SECONDS = 5 * 60;

type AdminAuthSettings = {
  BETTER_AUTH_SECRET: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  MICROSOFT_CLIENT_ID: string;
  MICROSOFT_CLIENT_SECRET: string;
  MICROSOFT_TENANT_ID: string;
};

type CachedAuth = {
  auth: AuthInstance;
  fingerprint: string;
};

/** Reads the secret JSON. Tests pass a stub. Production uses Powertools. */
export type AdminAuthSecretReader = (secretId: string) => Promise<unknown>;

let stageDatabase: StageDatabase | undefined;
const authByBaseUrl = new Map<string, CachedAuth>();

const requireSetting = (env: NodeJS.ProcessEnv, name: keyof AdminAuthSettings): string => {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is missing`);
  }
  return value;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readSecretField = (
  secret: Record<string, unknown>,
  name: keyof AdminAuthSettings,
): string => {
  const value = secret[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} is missing`);
  }
  return value.trim();
};

const settingsFromEnv = (env: NodeJS.ProcessEnv): AdminAuthSettings => ({
  BETTER_AUTH_SECRET: requireSetting(env, 'BETTER_AUTH_SECRET'),
  GITHUB_CLIENT_ID: requireSetting(env, 'GITHUB_CLIENT_ID'),
  GITHUB_CLIENT_SECRET: requireSetting(env, 'GITHUB_CLIENT_SECRET'),
  MICROSOFT_CLIENT_ID: requireSetting(env, 'MICROSOFT_CLIENT_ID'),
  MICROSOFT_CLIENT_SECRET: requireSetting(env, 'MICROSOFT_CLIENT_SECRET'),
  MICROSOFT_TENANT_ID: requireSetting(env, 'MICROSOFT_TENANT_ID'),
});

const settingsFromSecret = (secret: Record<string, unknown>): AdminAuthSettings => ({
  BETTER_AUTH_SECRET: readSecretField(secret, 'BETTER_AUTH_SECRET'),
  GITHUB_CLIENT_ID: readSecretField(secret, 'GITHUB_CLIENT_ID'),
  GITHUB_CLIENT_SECRET: readSecretField(secret, 'GITHUB_CLIENT_SECRET'),
  MICROSOFT_CLIENT_ID: readSecretField(secret, 'MICROSOFT_CLIENT_ID'),
  MICROSOFT_CLIENT_SECRET: readSecretField(secret, 'MICROSOFT_CLIENT_SECRET'),
  MICROSOFT_TENANT_ID: readSecretField(secret, 'MICROSOFT_TENANT_ID'),
});

const settingsFingerprint = (settings: AdminAuthSettings): string =>
  [
    settings.BETTER_AUTH_SECRET,
    settings.GITHUB_CLIENT_ID,
    settings.GITHUB_CLIENT_SECRET,
    settings.MICROSOFT_CLIENT_ID,
    settings.MICROSOFT_CLIENT_SECRET,
    settings.MICROSOFT_TENANT_ID,
  ].join('\u0000');

const fetchAdminAuthSecret: AdminAuthSecretReader = (secretId) =>
  getSecret(secretId, {
    maxAge: ADMIN_AUTH_SECRET_MAX_AGE_SECONDS,
    transform: 'json',
  });

const loadSettings = async (
  env: NodeJS.ProcessEnv,
  readSecret: AdminAuthSecretReader,
): Promise<AdminAuthSettings> => {
  const secretId = env[ADMIN_AUTH_SECRET_ARN_ENV]?.trim();
  if (!secretId) {
    return settingsFromEnv(env);
  }

  const value = await readSecret(secretId);
  if (!isRecord(value)) {
    throw new Error('Admin auth secret must be a JSON object');
  }
  return settingsFromSecret(value);
};

const stageDatabaseClient = (env: NodeJS.ProcessEnv): StageDatabase => {
  if (stageDatabase) {
    return stageDatabase;
  }
  const settings = readAuroraSettings(env);
  stageDatabase = drizzle({
    client: createStageDatabaseClient(env),
    database: settings.databaseName,
    relations: authRelations,
    resourceArn: settings.clusterArn,
    secretArn: settings.secretArn,
  });
  return stageDatabase;
};

/**
 * One Better Auth instance per public origin and secret contents.
 * The instance is rebuilt when the fetched secret changes, so a Secrets Manager
 * update is used after the Powertools cache expires. No redeploy.
 * Local dev omits `ADMIN_AUTH_SECRET_ARN` and reads the same keys from the environment.
 */
export const resolveAuth = async (
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
  readSecret: AdminAuthSecretReader = fetchAdminAuthSecret,
): Promise<AuthInstance> => {
  const baseURL = resolveAuthBaseUrl(request, env);
  const settings = await loadSettings(env, readSecret);
  const fingerprint = settingsFingerprint(settings);
  const cached = authByBaseUrl.get(baseURL);
  if (cached?.fingerprint === fingerprint) {
    return cached.auth;
  }

  const created = createAuth({
    baseURL,
    db: stageDatabaseClient(env),
    providers: {
      github: {
        clientId: settings.GITHUB_CLIENT_ID,
        clientSecret: settings.GITHUB_CLIENT_SECRET,
      },
      microsoft: {
        clientId: settings.MICROSOFT_CLIENT_ID,
        clientSecret: settings.MICROSOFT_CLIENT_SECRET,
        tenantId: settings.MICROSOFT_TENANT_ID,
      },
    },
    secret: settings.BETTER_AUTH_SECRET,
  });
  authByBaseUrl.set(baseURL, { auth: created, fingerprint });
  return created;
};
