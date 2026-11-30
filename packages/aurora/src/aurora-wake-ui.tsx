import { useEffect, useRef } from 'react';
import { AURORA_WAKE_MESSAGE, untilAuroraReady } from './aurora-wake.ts';

type AuroraRead = { status: string };

/**
 * Continues a server-function read that already returned `waking`.
 * The first Data API call stays on the server so SSR does not sit through the resume.
 * This effect runs in the browser, where the toast is already on screen.
 */
export const useAuroraWakeRetry = <T extends AuroraRead>(
  status: string | undefined,
  read: () => Promise<T>,
  onSettled: (result: T) => void,
): { waking: boolean } => {
  const readRef = useRef(read);
  const settledRef = useRef(onSettled);

  useEffect(() => {
    readRef.current = read;
    settledRef.current = onSettled;
  }, [onSettled, read]);

  useEffect(() => {
    if (status !== 'waking') {
      return;
    }
    let cancelled = false;
    void untilAuroraReady(() => readRef.current()).then((result) => {
      if (!cancelled) {
        settledRef.current(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [status]);

  return { waking: status === 'waking' };
};

export const AuroraWakeToast = ({ open }: { open: boolean }) => {
  if (!open) {
    return null;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        background: '#1d4226',
        borderRadius: '0.75rem',
        bottom: '1.5rem',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
        color: '#f7f7f5',
        fontSize: '0.875rem',
        lineHeight: 1.4,
        maxWidth: '24rem',
        padding: '0.75rem 1rem',
        position: 'fixed',
        right: '1.5rem',
        zIndex: 40,
      }}
    >
      {AURORA_WAKE_MESSAGE}
    </div>
  );
};
