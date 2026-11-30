import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  AURORA_WAKE_TOAST,
  type AuroraSession,
  auroraWakeVisible,
  beginAuroraPing,
  readAuroraAwake,
  releaseAuroraPing,
  rememberAuroraAwake,
  subscribeAuroraAwake,
  subscribeAuroraWait,
  watchAuroraRequest,
} from './aurora-wake.ts';

export type AuroraReadiness = {
  ready: boolean;
  waking: boolean;
};

const ReadinessContext = createContext<AuroraReadiness>({ ready: true, waking: false });

const browserSession = (): AuroraSession => window.sessionStorage;

const useAuroraRemembered = (): boolean =>
  useSyncExternalStore(
    subscribeAuroraAwake,
    () => readAuroraAwake(browserSession()),
    () => false,
  );

const useAuroraWaiting = (): boolean =>
  useSyncExternalStore(subscribeAuroraWait, auroraWakeVisible, () => false);

/**
 * Pings Aurora once per tab after mount, outside the SSR path.
 * The toast appears only after the ping or a later Data API call stays in flight.
 */
export const AuroraWakeProvider = ({
  children,
  ping,
}: {
  children: React.ReactNode;
  ping: () => Promise<{ resumed: boolean }>;
}) => {
  const remembered = useAuroraRemembered();
  const waiting = useAuroraWaiting();
  const pingRef = useRef(ping);

  useEffect(() => {
    pingRef.current = ping;
  }, [ping]);

  useEffect(() => {
    if (remembered || typeof window === 'undefined') {
      return;
    }
    const storage = browserSession();
    if (!beginAuroraPing(storage)) {
      return;
    }
    void watchAuroraRequest(pingRef.current()).then(
      (result) => {
        if (!result.resumed) {
          rememberAuroraAwake(storage);
        }
      },
      () => {
        releaseAuroraPing();
      },
    );
  }, [remembered]);

  const readiness = useMemo(
    () => ({
      ready: !waiting,
      waking: waiting,
    }),
    [waiting],
  );

  return (
    <ReadinessContext.Provider value={readiness}>
      {children}
      <AuroraWakeToast open={waiting} />
    </ReadinessContext.Provider>
  );
};

export const useAuroraReadiness = (): AuroraReadiness => useContext(ReadinessContext);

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
      {AURORA_WAKE_TOAST}
    </div>
  );
};
