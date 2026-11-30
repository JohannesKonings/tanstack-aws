import { describe, expect, it } from 'vite-plus/test';
import { listenAddressFromLambdaEndpoint } from '../lambda-web-endpoint.js';

describe('listenAddressFromLambdaEndpoint', () => {
  it('keeps an IPv4 host and port', () => {
    expect(listenAddressFromLambdaEndpoint('127.0.0.1:8080')).toEqual({
      host: '127.0.0.1',
      port: '8080',
    });
  });

  it('strips brackets from an IPv6 host', () => {
    expect(listenAddressFromLambdaEndpoint('[::1]:8080')).toEqual({
      host: '::1',
      port: '8080',
    });
  });

  it('rejects an address without a port', () => {
    expect(() => listenAddressFromLambdaEndpoint('localhost')).toThrow(
      /AWS_LAMBDA_HTTP_ENDPOINT must be a host:port address/,
    );
  });
});
