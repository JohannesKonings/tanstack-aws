import { createClientOnlyFn, createIsomorphicFn, createServerOnlyFn } from '@tanstack/react-start';
import { describe, expect, it } from 'vite-plus/test';

const readOnServer = createServerOnlyFn(() => 'server');
const readOnClient = createClientOnlyFn(() => 'client');
const describeRuntime = createIsomorphicFn()
  .server(() => 'server')
  .client(() => 'client');

describe('Start compiler in the Vitest server project', () => {
  it('runs the server implementation', () => {
    expect(readOnServer()).toBe('server');
    expect(describeRuntime()).toBe('server');
  });

  it('rejects a client-only function', () => {
    expect(() => readOnClient()).toThrow(
      'createClientOnlyFn() functions can only be called on the client!',
    );
  });
});
