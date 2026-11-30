import { DatabaseResumingException, ExecuteStatementCommand } from '@aws-sdk/client-rds-data';
import { describe, expect, it } from 'vite-plus/test';
import {
  attachResumeRetry,
  AURORA_AWAKE_SESSION_KEY,
  auroraQueryEnabled,
  type AuroraSession,
  auroraWakeVisible,
  auroraWriteControl,
  beginAuroraPing,
  readAuroraAwake,
  releaseAuroraPing,
  rememberAuroraAwake,
  retryWhileDatabaseResumes,
  watchAuroraRequest,
  withAuroraResumeScope,
} from './aurora-wake.ts';
import { pingStageDatabase, probeStageDatabase } from './ping-stage-database.ts';

const resumeError = () => new DatabaseResumingException({ $metadata: {}, message: 'paused' });

const memorySession = (initial?: string): AuroraSession => {
  const values = new Map<string, string>();
  if (initial) {
    values.set(AURORA_AWAKE_SESSION_KEY, initial);
  }
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
};

const clockedSleep = () => {
  const sleeps: number[] = [];
  let clock = 0;
  return {
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms;
      sleeps.push(ms);
    },
    sleeps,
  };
};

const scriptedClient = (steps: Array<'resume' | 'ok'>) => {
  const sql: string[] = [];
  const timing = clockedSleep();
  const client = {
    async send(command: ExecuteStatementCommand) {
      sql.push(command.input.sql ?? '');
      const step = steps.shift();
      if (step === 'resume') {
        throw resumeError();
      }
      return { $metadata: {} };
    },
  };
  return {
    client: attachResumeRetry(client, { now: timing.now, sleep: timing.sleep }),
    sleeps: timing.sleeps,
    sql,
  };
};

describe('resume retry on the Data API client', () => {
  it('retries a select that was rejected before execution, then returns the result', async () => {
    const { client, sleeps, sql } = scriptedClient(['resume', 'ok']);

    await client.send(
      new ExecuteStatementCommand({
        resourceArn: 'arn:cluster',
        secretArn: 'arn:secret',
        sql: 'select * from persons',
      }),
    );

    expect(sql).toEqual(['select * from persons', 'select * from persons']);
    expect(sleeps).toEqual([1_000]);
  });

  it('retries an insert that was rejected before execution, then returns the result', async () => {
    const { client, sleeps, sql } = scriptedClient(['resume', 'resume', 'ok']);

    await client.send(
      new ExecuteStatementCommand({
        resourceArn: 'arn:cluster',
        secretArn: 'arn:secret',
        sql: 'insert into persons (id) values (:id)',
      }),
    );

    expect(sql).toEqual([
      'insert into persons (id) values (:id)',
      'insert into persons (id) values (:id)',
      'insert into persons (id) values (:id)',
    ]);
    expect(sleeps).toEqual([1_000, 2_000]);
  });

  it('does not retry a statement Aurora actually executed', async () => {
    let calls = 0;
    await expect(
      retryWhileDatabaseResumes(async () => {
        calls += 1;
        throw new Error('duplicate key');
      }),
    ).rejects.toThrow('duplicate key');
    expect(calls).toBe(1);
  });
});

describe('stage database ping', () => {
  const env = {
    AURORA_CLUSTER_ARN: 'arn:aws:rds:us-east-2:123456789012:cluster:shared',
    AURORA_DATABASE_NAME: 'tanstackaws',
    AURORA_SCHEMA: 'default',
    AURORA_SECRET_ARN: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:shared',
  };

  it('runs SELECT 1 through the resuming client and fires once per tab', async () => {
    const storage = memorySession();
    const { client, sql } = scriptedClient(['resume', 'ok']);
    expect(beginAuroraPing(storage)).toBe(true);
    expect(beginAuroraPing(storage)).toBe(false);

    await pingStageDatabase(env, client);

    expect(sql).toEqual(['SELECT 1', 'SELECT 1']);
    rememberAuroraAwake(storage);
    releaseAuroraPing();
    expect(readAuroraAwake(storage)).toBe(true);
    expect(beginAuroraPing(storage)).toBe(false);
    releaseAuroraPing();
  });

  it('returns the resume flag after one rejected SELECT 1', async () => {
    let calls = 0;
    const result = await probeStageDatabase(env, {
      async send() {
        calls += 1;
        throw resumeError();
      },
    });

    expect(result).toEqual({ resumed: true });
    expect(calls).toBe(1);
  });
});

describe('waking toast signal', () => {
  const manualSchedule = () => {
    let scheduled: (() => void) | undefined;
    return {
      clear: () => {},
      delayMs: 2_000,
      fire: () => scheduled?.(),
      schedule: (callback: () => void, delayMs: number) => {
        expect(delayMs).toBe(2_000);
        scheduled = callback;
        return 1;
      },
    };
  };

  it('does not show the toast for a warm call that finishes before 2 seconds', async () => {
    const timing = manualSchedule();
    await watchAuroraRequest(Promise.resolve({ resumed: false }), timing);
    expect(auroraWakeVisible()).toBe(false);
  });

  it('shows the toast after 2 seconds in flight and hides it when the call finishes', async () => {
    const timing = manualSchedule();
    let resolveWork: (() => void) | undefined;
    const tracked = watchAuroraRequest(
      new Promise<void>((resolve) => {
        resolveWork = resolve;
      }),
      timing,
    );

    expect(auroraWakeVisible()).toBe(false);
    timing.fire();
    expect(auroraWakeVisible()).toBe(true);
    resolveWork?.();
    await tracked;
    expect(auroraWakeVisible()).toBe(false);
  });

  it('shows the toast when a call reports a resume while another call is still in flight', async () => {
    const timing = manualSchedule();
    let resolveSlow: ((value: { resumed: boolean }) => void) | undefined;
    const slow = watchAuroraRequest(
      new Promise<{ resumed: boolean }>((resolve) => {
        resolveSlow = resolve;
      }),
      timing,
    );
    await watchAuroraRequest(Promise.resolve({ resumed: true }), timing);

    expect(auroraWakeVisible()).toBe(true);
    resolveSlow?.({ resumed: false });
    await slow;
    expect(auroraWakeVisible()).toBe(false);
  });
});

describe('resume scope', () => {
  it('records DatabaseResumingException for the server call that hit it', async () => {
    const { resumed } = await withAuroraResumeScope(() =>
      retryWhileDatabaseResumes(
        async () => {
          throw resumeError();
        },
        { budgetMs: 0, sleep: async () => {} },
      ).catch(() => 'rejected'),
    );

    expect(resumed).toBe(true);
  });
});

describe('aurora page queries', () => {
  it('stays disabled on the server so the shell does not wait for Aurora', () => {
    expect(auroraQueryEnabled(true)).toBe(false);
    expect(auroraQueryEnabled(false)).toBe(true);
  });
});

describe('write controls', () => {
  it('keeps save disabled with a waiting label until the database is ready', () => {
    expect(auroraWriteControl(false)).toEqual({
      disabled: true,
      waitingLabel: 'Waking up the database…',
    });
    expect(auroraWriteControl(true)).toEqual({
      disabled: false,
      waitingLabel: undefined,
    });
  });
});
