import { AuroraConfigurationError } from './client.ts';
import { isDatabaseResumingError } from './database-resuming.ts';

export const AURORA_WAKE_BUDGET_MS = 30_000;
export const AURORA_WAKE_MESSAGE = 'Waking up the database, this can take up to ~15 seconds';

const INITIAL_DELAY_MS = 1_000;
const MAX_DELAY_MS = 8_000;

export type AuroraAccessStatus = { status: 'configuration-error' } | { status: 'waking' };

export type AuroraWakeOptions = {
  budgetMs?: number;
  now?: () => number;
  onReady?: () => void;
  onWaking?: () => void;
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Maps a Data API failure onto a page status. Other errors stay thrown. */
export const mapAuroraAccessError = (error: unknown): AuroraAccessStatus | undefined => {
  if (error instanceof AuroraConfigurationError) {
    return { status: 'configuration-error' };
  }
  if (isDatabaseResumingError(error)) {
    return { status: 'waking' };
  }
  return undefined;
};

/**
 * Re-reads while Aurora Serverless is resuming.
 * Waits at most `budgetMs` (default 30 seconds) between the first waking result and giving up.
 * Delays grow from 1 second and cap at 8 seconds.
 */
export const untilAuroraReady = async <T extends { status: string }>(
  read: () => Promise<T>,
  options: AuroraWakeOptions = {},
): Promise<T> => {
  const budgetMs = options.budgetMs ?? AURORA_WAKE_BUDGET_MS;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const started = now();
  let delayMs = INITIAL_DELAY_MS;
  let announced = false;

  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- each read waits for the previous resume attempt
    const result = await read();
    if (result.status !== 'waking') {
      if (announced) {
        options.onReady?.();
      }
      return result;
    }
    if (!announced) {
      announced = true;
      options.onWaking?.();
    }
    const remaining = budgetMs - (now() - started);
    if (remaining <= 0) {
      return result;
    }
    const wait = Math.min(delayMs, MAX_DELAY_MS, remaining);
    // oxlint-disable-next-line no-await-in-loop -- backoff while Aurora resumes
    await sleep(wait);
    delayMs = Math.min(delayMs * 2, MAX_DELAY_MS);
  }
};
