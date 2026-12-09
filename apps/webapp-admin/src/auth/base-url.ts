export class AuthBaseUrlError extends Error {
  constructor() {
    super('Auth base URL is missing');
    this.name = 'AuthBaseUrlError';
  }
}

const firstHeaderValue = (value: string | null): string | undefined => {
  const first = value?.split(',')[0]?.trim();
  return first ? first : undefined;
};

/**
 * Public origin for OAuth callbacks.
 * `BETTER_AUTH_URL` wins (local dev and prod). Otherwise the viewer host stamped by CloudFront.
 */
export const resolveAuthBaseUrl = (request: Request, env: NodeJS.ProcessEnv): string => {
  const configured = env.BETTER_AUTH_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }

  const host = firstHeaderValue(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
  );
  if (!host) {
    throw new AuthBaseUrlError();
  }

  const forwardedProto = firstHeaderValue(request.headers.get('x-forwarded-proto'));
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto = forwardedProto ?? (local ? 'http' : 'https');
  return `${proto}://${host}`;
};
