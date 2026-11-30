const RESUMING_EXCEPTION = 'DatabaseResumingException';
const RESUMING_MESSAGE = 'resuming after being auto-paused';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const namesException = (value: Record<string, unknown>): boolean => {
  const labels = [text(value.name), text(value.Code), text(value.__type)];
  return labels.some(
    (label) => label === RESUMING_EXCEPTION || label.endsWith(`#${RESUMING_EXCEPTION}`),
  );
};

/**
 * RDS Data API signals a paused Aurora Serverless instance with
 * `DatabaseResumingException` (HTTP 400). Drizzle's Data API session rethrows
 * that SDK error. The message fragment is the same signal when a wrapper keeps
 * only the text.
 */
export const isDatabaseResumingError = (error: unknown): boolean => {
  const seen = new Set<unknown>();

  const visit = (value: unknown): boolean => {
    if (seen.has(value)) {
      return false;
    }
    if (typeof value === 'string') {
      return value.includes(RESUMING_EXCEPTION) || value.includes(RESUMING_MESSAGE);
    }
    if (!isRecord(value)) {
      return false;
    }
    seen.add(value);
    if (namesException(value)) {
      return true;
    }
    const message = text(value.message);
    if (message.includes(RESUMING_EXCEPTION) || message.includes(RESUMING_MESSAGE)) {
      return true;
    }
    return visit(value.cause);
  };

  return visit(error);
};
