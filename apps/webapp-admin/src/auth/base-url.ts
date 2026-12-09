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

const httpProtocol = (value: string | null): 'http' | 'https' | undefined => {
  const proto = firstHeaderValue(value)?.toLowerCase();
  if (proto === 'http' || proto === 'https') {
    return proto;
  }
  return undefined;
};

const localProtocol = (request: Request): 'http' | 'https' => {
  return httpProtocol(request.headers.get('x-forwarded-proto')) ?? 'http';
};

/**
 * Public origin for OAuth callbacks.
 * `BETTER_AUTH_URL` wins (local dev and prod). Otherwise the viewer host stamped by CloudFront.
 * The scheme is `CloudFront-Forwarded-Proto` when the origin request policy forwards it.
 * A public host without that header is https, because the distribution redirects HTTP to HTTPS.
 * Viewer-supplied `X-Forwarded-Proto` is ignored there: CloudFront Functions cannot overwrite it.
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

  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const cloudfrontProto = httpProtocol(request.headers.get('cloudfront-forwarded-proto'));
  const proto = cloudfrontProto ?? (local ? localProtocol(request) : 'https');
  return `${proto}://${host}`;
};
