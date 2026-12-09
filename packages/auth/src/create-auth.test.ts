import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/aws-data-api/pg';
import { describe, expect, it } from 'vite-plus/test';
import { AUTH_COOKIE_CACHE_MAX_AGE_SECONDS } from './auth-behavior.ts';
import { createAuth } from './create-auth.ts';

const secret = 'test-secret-that-is-at-least-32-chars';

const providers = {
  github: { clientId: 'github-client', clientSecret: 'github-secret' },
  microsoft: {
    clientId: 'entra-client',
    clientSecret: 'entra-secret',
    tenantId: '00000000-0000-0000-0000-000000000001',
  },
};

const database = () =>
  drizzle.mock({
    database: 'stage',
    resourceArn: 'arn:aws:rds:us-east-2:123456789012:cluster:stage',
    secretArn: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:stage',
  });

describe('createAuth', () => {
  it('configures GitHub and Microsoft Entra ID, and leaves email password off', () => {
    const auth = createAuth({
      baseURL: 'https://admin.example.com/',
      db: database(),
      providers,
      secret,
    });

    expect(auth.options.baseURL).toBe('https://admin.example.com');
    expect(auth.options.secret).toBe(secret);
    expect(auth.options.emailAndPassword?.enabled).toBe(false);
    expect(auth.options.socialProviders?.github).toMatchObject({
      clientId: 'github-client',
      clientSecret: 'github-secret',
    });
    expect(auth.options.socialProviders?.microsoft).toMatchObject({
      clientId: 'entra-client',
      clientSecret: 'entra-secret',
      tenantId: '00000000-0000-0000-0000-000000000001',
    });
    expect(Object.keys(auth.options.socialProviders ?? {}).sort()).toEqual(['github', 'microsoft']);
    expect(auth.options.session?.cookieCache).toEqual({
      enabled: true,
      maxAge: AUTH_COOKIE_CACHE_MAX_AGE_SECONDS,
    });
    expect(AUTH_COOKIE_CACHE_MAX_AGE_SECONDS).toBe(300);
    expect(auth.options.telemetry?.enabled).toBe(false);
  });

  it('rejects a short secret before building an auth instance', () => {
    expect(() =>
      createAuth({
        baseURL: 'https://admin.example.com',
        db: database(),
        providers,
        secret: 'too-short',
      }),
    ).toThrow('Auth secret must be at least 32 characters');
  });

  it('does not import a Postgres driver', () => {
    const sourceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)));
    const files = readdirSync(sourceRoot).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );
    const forbidden = /postgres-js|drizzle-orm\/postgres-js|from ['"]pg['"]|from ['"]postgres['"]/;

    for (const name of files) {
      expect(readFileSync(path.join(sourceRoot, name), 'utf8')).not.toMatch(forbidden);
    }
  });
});
