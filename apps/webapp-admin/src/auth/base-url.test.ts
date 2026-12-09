import { describe, expect, it } from 'vite-plus/test';
import { AuthBaseUrlError, resolveAuthBaseUrl } from './base-url.ts';

const requestWith = (headers: Record<string, string>): Request =>
  new Request('https://function-url.lambda-url.us-east-2.on.aws/sign-in', { headers });

describe('admin auth base URL', () => {
  it('uses BETTER_AUTH_URL when the stage sets one', () => {
    const request = requestWith({ host: 'd111.cloudfront.net' });
    expect(
      resolveAuthBaseUrl(request, { BETTER_AUTH_URL: 'https://admin.tanstack-aws-examples.com/' }),
    ).toBe('https://admin.tanstack-aws-examples.com');
  });

  it('uses the CloudFront viewer host when the stage has no fixed hostname', () => {
    const request = requestWith({
      'x-forwarded-host': 'd111.cloudfront.net',
      'x-forwarded-proto': 'https',
    });
    expect(resolveAuthBaseUrl(request, {})).toBe('https://d111.cloudfront.net');
  });

  it('uses http for localhost when no protocol is forwarded', () => {
    const request = requestWith({ host: 'localhost:3001' });
    expect(resolveAuthBaseUrl(request, {})).toBe('http://localhost:3001');
  });

  it('fails when neither the environment nor the request names a host', () => {
    expect(() => resolveAuthBaseUrl(new Request('https://example.com/sign-in'), {})).toThrow(
      AuthBaseUrlError,
    );
  });
});
