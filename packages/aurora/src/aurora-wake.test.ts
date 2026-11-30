import { DatabaseErrorException, DatabaseResumingException } from '@aws-sdk/client-rds-data';
import { describe, expect, it } from 'vite-plus/test';
import { untilAuroraReady } from './aurora-wake.ts';
import { isDatabaseResumingError } from './database-resuming.ts';

const immediateSleep = (): Promise<void> => Promise.resolve();

describe('DatabaseResumingException', () => {
  it('matches the RDS Data API exception the Drizzle session rethrows', () => {
    const error = new DatabaseResumingException({
      $metadata: {},
      message: 'A request was cancelled because the Aurora Serverless DB instance was paused.',
    });

    expect(error.name).toBe('DatabaseResumingException');
    expect(isDatabaseResumingError(error)).toBe(true);
  });

  it('matches a wrapped cause and the service message fragment', () => {
    const wrapped = new Error('Failed query', {
      cause: new DatabaseResumingException({ $metadata: {}, message: 'paused' }),
    });
    const messageOnly = new Error('Database resuming after being auto-paused');

    expect(isDatabaseResumingError(wrapped)).toBe(true);
    expect(isDatabaseResumingError(messageOnly)).toBe(true);
  });

  it('ignores other Data API failures', () => {
    const error = new DatabaseErrorException({
      $metadata: {},
      message: 'syntax error',
    });

    expect(isDatabaseResumingError(error)).toBe(false);
    expect(isDatabaseResumingError(new Error('access denied'))).toBe(false);
  });
});

describe('untilAuroraReady', () => {
  it('returns a ready read without waiting or announcing a wake', async () => {
    const sleeps: number[] = [];
    const events: string[] = [];

    const result = await untilAuroraReady(
      async () => ({ status: 'ready' as const, value: 'rows' }),
      {
        onReady: () => events.push('ready'),
        onWaking: () => events.push('waking'),
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    expect(result).toEqual({ status: 'ready', value: 'rows' });
    expect(sleeps).toEqual([]);
    expect(events).toEqual([]);
  });

  it('retries a mocked Data API client with backoff and signals waking once', async () => {
    const client = {
      calls: 0,
      async send(): Promise<string> {
        this.calls += 1;
        if (this.calls < 3) {
          throw new DatabaseResumingException({ $metadata: {}, message: 'paused' });
        }
        return 'rows';
      },
    };
    const sleeps: number[] = [];
    const events: string[] = [];
    let clock = 0;

    const result = await untilAuroraReady(
      async () => {
        try {
          const value = await client.send();
          return { status: 'ready' as const, value };
        } catch (error) {
          if (isDatabaseResumingError(error)) {
            return { status: 'waking' as const };
          }
          throw error;
        }
      },
      {
        now: () => clock,
        onReady: () => events.push('ready'),
        onWaking: () => events.push('waking'),
        sleep: async (ms) => {
          clock += ms;
          sleeps.push(ms);
        },
      },
    );

    expect(result).toEqual({ status: 'ready', value: 'rows' });
    expect(client.calls).toBe(3);
    expect(sleeps).toEqual([1_000, 2_000]);
    expect(events).toEqual(['waking', 'ready']);
  });

  it('stops after about 30 seconds and leaves the waking status in place', async () => {
    const sleeps: number[] = [];
    let clock = 0;
    let calls = 0;

    const result = await untilAuroraReady(
      async () => {
        calls += 1;
        return { status: 'waking' as const };
      },
      {
        now: () => clock,
        onWaking: () => {},
        sleep: async (ms) => {
          clock += ms;
          sleeps.push(ms);
        },
      },
    );

    expect(result).toEqual({ status: 'waking' });
    expect(sleeps).toEqual([1_000, 2_000, 4_000, 8_000, 8_000, 7_000]);
    expect(clock).toBe(30_000);
    expect(calls).toBe(sleeps.length + 1);
  });

  it('does not retry a failure that is not a resume', async () => {
    let calls = 0;

    await expect(
      untilAuroraReady(
        async () => {
          calls += 1;
          throw new Error('access denied');
        },
        { sleep: immediateSleep },
      ),
    ).rejects.toThrow('access denied');
    expect(calls).toBe(1);
  });
});
