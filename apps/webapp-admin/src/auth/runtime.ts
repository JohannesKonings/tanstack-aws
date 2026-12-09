import { createStageDatabaseClient, readAuroraSettings } from '@tanstack-aws/aurora';
import { authRelations } from '@tanstack-aws/auth/schema';
import { createAuth } from '@tanstack-aws/auth/server';
import { drizzle } from 'drizzle-orm/aws-data-api/pg';
import { resolveAuthBaseUrl } from './base-url.ts';

type StageDatabase = ReturnType<typeof drizzle>;

let stageDatabase: StageDatabase | undefined;
const authByBaseUrl = new Map<string, ReturnType<typeof createAuth>>();

const requireSetting = (env: NodeJS.ProcessEnv, name: string): string => {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is missing`);
  }
  return value;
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

/** One Better Auth instance per public origin. The Drizzle client is the app's Data API client. */
export const resolveAuth = (request: Request, env: NodeJS.ProcessEnv = process.env) => {
  const baseURL = resolveAuthBaseUrl(request, env);
  const existing = authByBaseUrl.get(baseURL);
  if (existing) {
    return existing;
  }
  const created = createAuth({
    baseURL,
    db: stageDatabaseClient(env),
    providers: {
      github: {
        clientId: requireSetting(env, 'GITHUB_CLIENT_ID'),
        clientSecret: requireSetting(env, 'GITHUB_CLIENT_SECRET'),
      },
      microsoft: {
        clientId: requireSetting(env, 'MICROSOFT_CLIENT_ID'),
        clientSecret: requireSetting(env, 'MICROSOFT_CLIENT_SECRET'),
        tenantId: requireSetting(env, 'MICROSOFT_TENANT_ID'),
      },
    },
    secret: requireSetting(env, 'BETTER_AUTH_SECRET'),
  });
  authByBaseUrl.set(baseURL, created);
  return created;
};
