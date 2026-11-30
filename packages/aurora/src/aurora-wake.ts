import { isDatabaseResumingError } from './database-resuming.ts';

export const AURORA_WAKE_BUDGET_MS = 30_000;
export const AURORA_WAKE_TOAST = 'Waking up the database, please wait';
export const AURORA_WRITE_WAITING = 'Waking up the database…';
export const AURORA_AWAKE_SESSION_KEY = 'tanstack-aws.aurora-awake';

const INITIAL_DELAY_MS = 1_000;
const MAX_DELAY_MS = 8_000;
export const AURORA_WAKE_TOAST_AFTER_MS = 2_000;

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
      noteDatabaseResuming();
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

const resumeScopes: { resumed: boolean }[] = [];

/** Marks the active server call when the Data API rejects a statement before it runs. */
export const noteDatabaseResuming = (): void => {
  const scope = resumeScopes.at(-1);
  if (scope) {
    scope.resumed = true;
  }
};

/** Runs one server call so its Data API retries can report whether Aurora resumed. */
export const withAuroraResumeScope = async <T>(
  operation: () => Promise<T>,
): Promise<{ result: T; resumed: boolean }> => {
  const scope = { resumed: false };
  resumeScopes.push(scope);
  try {
    const result = await operation();
    return { result, resumed: scope.resumed };
  } finally {
    resumeScopes.pop();
  }
};

export const readAuroraResumed = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && 'resumed' in value && value.resumed === true;

type WakeState = {
  inFlight: number;
  resumeSeen: boolean;
  slow: boolean;
};

const wakeState: WakeState = { inFlight: 0, resumeSeen: false, slow: false };

/** Toast and disabled saves: a real resume, or a call that is still in flight after 2 seconds. */
export const isAuroraWakeVisible = (state: WakeState = wakeState): boolean =>
  state.inFlight > 0 && (state.resumeSeen || state.slow);

export const auroraWakeVisible = (): boolean => isAuroraWakeVisible();

const listeners = new Set<() => void>();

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

const resetWakeState = (): void => {
  if (wakeState.inFlight === 0) {
    wakeState.resumeSeen = false;
    wakeState.slow = false;
  }
};

/** Tracks a browser call. A warm call under 2 seconds does not show the toast. */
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
  wakeState.inFlight += 1;
  emitWait();
  const schedule =
    options.schedule ?? ((callback, delayMs) => window.setTimeout(callback, delayMs));
  const clear = options.clear ?? ((id) => window.clearTimeout(id));
  const timer = schedule(() => {
    wakeState.slow = true;
    emitWait();
  }, options.delayMs ?? AURORA_WAKE_TOAST_AFTER_MS);
  return work
    .then(
      (result) => {
        if (readAuroraResumed(result)) {
          wakeState.resumeSeen = true;
          emitWait();
        }
        return result;
      },
      (error: unknown) => {
        throw error;
      },
    )
    .finally(() => {
      clear(timer);
      wakeState.inFlight -= 1;
      resetWakeState();
      emitWait();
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

/** Aurora page queries run in the browser so SSR can paint the shell first. */
export const auroraQueryEnabled = (isServer: boolean): boolean => !isServer;

export const auroraWriteControl = (
  ready: boolean,
): { disabled: boolean; waitingLabel: string | undefined } => {
  if (ready) {
    return { disabled: false, waitingLabel: undefined };
  }
  return { disabled: true, waitingLabel: AURORA_WRITE_WAITING };
};
