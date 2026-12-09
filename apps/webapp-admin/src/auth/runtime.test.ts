import { getSecret } from '@aws-lambda-powertools/parameters/secrets';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ADMIN_AUTH_SECRET_MAX_AGE_SECONDS, resolveAuth } from './runtime.ts';

vi.mock('@aws-lambda-powertools/parameters/secrets', () => ({
  getSecret: vi.fn(() => Promise.resolve(undefined)),
}));

const aurora = {
  AURORA_CLUSTER_ARN: 'arn:aws:rds:us-east-2:123456789012:cluster:shared',
  AURORA_DATABASE_NAME: 'feature_checkout',
  AURORA_SCHEMA: 'default',
  AURORA_SECRET_ARN: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:shared',
};

const secretJson = {
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-chars',
  GITHUB_CLIENT_ID: 'github-client',
  GITHUB_CLIENT_SECRET: 'github-secret',
  MICROSOFT_CLIENT_ID: 'entra-client',
  MICROSOFT_CLIENT_SECRET: 'entra-secret',
  MICROSOFT_TENANT_ID: '00000000-0000-0000-0000-000000000001',
};

const request = new Request('https://admin.example/api/auth/callback/github');

const authEnv = (baseURL: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...aurora,
  BETTER_AUTH_URL: baseURL,
  ...extra,
});

describe('resolveAuth', () => {
  beforeEach(() => {
    vi.mocked(getSecret).mockClear();
  });

  it('reads local dev settings from the environment and skips Secrets Manager', async () => {
    const readSecret = vi.fn(() => Promise.resolve(secretJson));
    const env = authEnv('http://localhost:3001', secretJson);

    const first = await resolveAuth(request, env, readSecret);
    const second = await resolveAuth(request, env, readSecret);

    expect(readSecret).not.toHaveBeenCalled();
    expect(getSecret).not.toHaveBeenCalled();
    expect(second).toBe(first);
    expect(first.options.secret).toBe(secretJson.BETTER_AUTH_SECRET);
    expect(first.options.socialProviders?.microsoft).toMatchObject({
      tenantId: secretJson.MICROSOFT_TENANT_ID,
    });
  });

  it('uses the fetched secret when the Lambda has an ARN, even if env still says replace-me', async () => {
    const arn = 'arn:aws:secretsmanager:us-east-2:123456789012:secret:admin-auth';
    const auth = await resolveAuth(
      request,
      authEnv('https://arn-wins.example', {
        ADMIN_AUTH_SECRET_ARN: arn,
        BETTER_AUTH_SECRET: 'replace-me',
        MICROSOFT_TENANT_ID: 'replace-me',
      }),
      () => Promise.resolve(secretJson),
    );

    expect(auth.options.secret).toBe(secretJson.BETTER_AUTH_SECRET);
    expect(auth.options.socialProviders?.microsoft).toMatchObject({
      tenantId: secretJson.MICROSOFT_TENANT_ID,
    });
  });

  it('keeps the auth instance until the secret JSON changes', async () => {
    let current = secretJson;
    const readSecret = () => Promise.resolve(current);
    const env = authEnv('https://refresh.example', {
      ADMIN_AUTH_SECRET_ARN: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:admin-auth',
    });

    const first = await resolveAuth(request, env, readSecret);
    const again = await resolveAuth(request, env, readSecret);
    current = {
      ...secretJson,
      MICROSOFT_TENANT_ID: '11111111-1111-1111-1111-111111111111',
    };
    const refreshed = await resolveAuth(request, env, readSecret);

    expect(again).toBe(first);
    expect(refreshed).not.toBe(first);
    expect(refreshed.options.socialProviders?.microsoft).toMatchObject({
      tenantId: '11111111-1111-1111-1111-111111111111',
    });
  });

  it('rejects a secret that is not the admin auth JSON object', async () => {
    const env = authEnv('https://bad-secret.example', {
      ADMIN_AUTH_SECRET_ARN: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:admin-auth',
    });

    await expect(resolveAuth(request, env, () => Promise.resolve('plain-text'))).rejects.toThrow(
      'Admin auth secret must be a JSON object',
    );
    await expect(
      resolveAuth(request, env, () => Promise.resolve({ ...secretJson, MICROSOFT_TENANT_ID: '' })),
    ).rejects.toThrow('MICROSOFT_TENANT_ID is missing');
  });

  it('loads the secret with Powertools JSON transform and a five-minute cache', async () => {
    const arn = 'arn:aws:secretsmanager:us-east-2:123456789012:secret:admin-AbCdEf';

    await expect(
      resolveAuth(request, authEnv('https://powertools.example', { ADMIN_AUTH_SECRET_ARN: arn })),
    ).rejects.toThrow('Admin auth secret must be a JSON object');

    expect(ADMIN_AUTH_SECRET_MAX_AGE_SECONDS).toBe(300);
    expect(getSecret).toHaveBeenCalledWith(arn, {
      maxAge: ADMIN_AUTH_SECRET_MAX_AGE_SECONDS,
      transform: 'json',
    });
  });
});
