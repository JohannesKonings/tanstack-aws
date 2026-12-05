import type { ConfigEnv, UserConfig } from 'vite-plus';
import { describe, expect, it } from 'vite-plus/test';
import { cdkDevServer } from './vite-plugin.ts';

const userConfig: UserConfig = {};

const plugin = cdkDevServer({
  awsRegion: 'us-east-2',
  outputs: { API_URL: 'ApiUrl' },
});

const participate = plugin.apply;
if (typeof participate !== 'function') {
  throw new Error('cdkDevServer must decide participation with an apply function');
}

const participates = (env: ConfigEnv): boolean => participate(userConfig, env);

const withVitest = (value: string | undefined, run: () => void): void => {
  const previous = process.env.VITEST;
  if (value === undefined) {
    delete process.env.VITEST;
  } else {
    process.env.VITEST = value;
  }
  try {
    run();
  } finally {
    if (previous === undefined) {
      delete process.env.VITEST;
    } else {
      process.env.VITEST = previous;
    }
  }
};

describe('cdk dev server participation', () => {
  it('looks up the stack during vite dev', () => {
    withVitest(undefined, () => {
      expect(participates({ command: 'serve', mode: 'development' })).toBe(true);
    });
  });

  it('looks up the stack for vite dev --mode test', () => {
    withVitest(undefined, () => {
      expect(participates({ command: 'serve', mode: 'test' })).toBe(true);
    });
  });

  it('stays out of a Vitest config load', () => {
    withVitest('true', () => {
      expect(participates({ command: 'serve', mode: 'test' })).toBe(false);
    });
  });

  it('stays out of a production build', () => {
    withVitest(undefined, () => {
      expect(participates({ command: 'build', mode: 'production' })).toBe(false);
    });
  });
});
