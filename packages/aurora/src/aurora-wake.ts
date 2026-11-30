import { isDatabaseResumingError } from './database-resuming.ts';

export const AURORA_WAKE_BUDGET_MS = 30_000;
export const AURORA_WAKE_TOAST = 'Waking up the database, please wait';
export const AURORA_WRITE_WAITING = 'Waking up the database…';
export const AURORA_AWAKE_SESSION_KEY = 'tanstack-aws.aurora-awake';

const INITIAL_DELAY_MS = 1_000;
const MAX_DELAY_MS = 8_000;
const TOAST_AFTER_MS = 300;

export type AuroraWakeRetryOptions = {
  budgetMs?: number;
  now?: () => number;
  onWaking?: () => void;
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Retries one RDS Data API call while Aurora Serverless resumes.
 *
 * `DatabaseResumingException` means the request was cancelled because the
 * instance was paused. The Data API starts the resume and does not run the
 * statement, so sending the same command again does not repeat a committed write.
 * BeginTransaction, CommitTransaction, RollbackTransaction, and ExecuteStatement
 * all travel through `RDSDataClient.send`, so they share this retry.
 *
 * @see https://docs.aws.amazon.com/rdsdataservice/latest/APIReference/API_ExecuteStatement.html
 */
export const retryWhileDatabaseResumes = async <T>(
  operation: () => Promise<T>,
  options: AuroraWakeRetryOptions = {},
): Promise<T> => {
  const budgetMs = options.budgetMs ?? AURORA_WAKE_BUDGET_MS;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const started = now();
  let delayMs = INITIAL_DELAY_MS;
  let announced = false;

  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- the next attempt waits for Aurora to resume
      return await operation();
    } catch (error) {
      if (!isDatabaseResumingError(error)) {
        throw error;
      }
      if (!announced) {
        announced = true;
        options.onWaking?.();
      }
      const remaining = budgetMs - (now() - started);
      if (remaining <= 0) {
        throw error;
      }
      const wait = Math.min(delayMs, MAX_DELAY_MS, remaining);
      // oxlint-disable-next-line no-await-in-loop -- backoff while the instance resumes
      await sleep(wait);
      delayMs = Math.min(delayMs * 2, MAX_DELAY_MS);
    }
  }
};

type SendClient = {
  send: (...args: never[]) => Promise<unknown>;
};

/** Every Data API command on this client retries while the cluster resumes. */
export const attachResumeRetry = <T extends SendClient>(
  client: T,
  options?: AuroraWakeRetryOptions,
): T => {
  const send = client.send.bind(client);
  const wrapped = (...args: never[]) => retryWhileDatabaseResumes(() => send(...args), options);
  client.send = wrapped as T['send'];
  return client;
};

const listeners = new Set<() => void>();
let slowCalls = 0;

const emitWait = () => {
  for (const listener of listeners) {
    listener();
  }
};

export const subscribeAuroraWait = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const auroraWaitCount = (): number => slowCalls;

/** Shows the waking toast while a browser call is still in flight after a short delay. */
export const watchAuroraRequest = <T>(
  work: Promise<T>,
  options: {
    clear?: (id: number) => void;
    delayMs?: number;
    schedule?: (callback: () => void, delayMs: number) => number;
  } = {},
): Promise<T> => {
  if (typeof window === 'undefined' && !options.schedule) {
    return work;
  }
  const schedule =
    options.schedule ?? ((callback, delayMs) => window.setTimeout(callback, delayMs));
  const clear = options.clear ?? ((id) => window.clearTimeout(id));
  let marked = false;
  const timer = schedule(() => {
    marked = true;
    slowCalls += 1;
    emitWait();
  }, options.delayMs ?? TOAST_AFTER_MS);
  return work.finally(() => {
    clear(timer);
    if (marked) {
      slowCalls -= 1;
      emitWait();
    }
  });
};

const awakeListeners = new Set<() => void>();

const emitAwake = () => {
  for (const listener of awakeListeners) {
    listener();
  }
};

export type AuroraSession = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

export const subscribeAuroraAwake = (listener: () => void): (() => void) => {
  awakeListeners.add(listener);
  return () => {
    awakeListeners.delete(listener);
  };
};

export const readAuroraAwake = (storage: AuroraSession | undefined): boolean =>
  storage?.getItem(AURORA_AWAKE_SESSION_KEY) === 'ready';

export const rememberAuroraAwake = (storage: AuroraSession): void => {
  storage.setItem(AURORA_AWAKE_SESSION_KEY, 'ready');
  emitAwake();
};

const pingStarted = { current: false };

/** One ping per browser tab. A remembered awake session does not ping again. */
export const beginAuroraPing = (storage: AuroraSession): boolean => {
  if (pingStarted.current || readAuroraAwake(storage)) {
    return false;
  }
  pingStarted.current = true;
  return true;
};

export const releaseAuroraPing = (): void => {
  pingStarted.current = false;
};

export const auroraWriteControl = (
  ready: boolean,
): { disabled: boolean; waitingLabel: string | undefined } => {
  if (ready) {
    return { disabled: false, waitingLabel: undefined };
  }
  return { disabled: true, waitingLabel: AURORA_WRITE_WAITING };
};
