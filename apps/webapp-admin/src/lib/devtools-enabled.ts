import { useRouterState } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';

/** Query key. `?devtools=1` turns the panel on. `0`, `false`, and `off` turn it off. */
export const DEVTOOLS_QUERY_PARAM = 'devtools';

const DEVTOOLS_SESSION_KEY = 'tanstack-aws-devtools';

export type DevtoolsSearchFlag = 'on' | 'off' | 'unset';

const listeners = new Set<() => void>();

export function devtoolsFlagFromSearch(search: string): DevtoolsSearchFlag {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(DEVTOOLS_QUERY_PARAM);
  if (value === null) return 'unset';
  if (value === '0' || value === 'false' || value === 'off') return 'off';
  return 'on';
}

export function resolveDevtoolsEnabled(input: {
  flag: DevtoolsSearchFlag;
  remembered: boolean;
}): boolean {
  if (input.flag === 'off') return false;
  if (input.flag === 'on') return true;
  return input.remembered;
}

export function subscribeDevtoolsSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readDevtoolsSession(): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  return sessionStorage.getItem(DEVTOOLS_SESSION_KEY) === '1';
}

function persistDevtoolsSession(enabled: boolean) {
  sessionStorage.setItem(DEVTOOLS_SESSION_KEY, enabled ? '1' : '0');
  for (const listener of listeners) listener();
}

/** Off unless this URL asks for devtools, or an earlier URL in this tab did. */
export function useDevtoolsEnabled(): boolean {
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const flag = devtoolsFlagFromSearch(searchStr);
  const remembered = useSyncExternalStore(
    subscribeDevtoolsSession,
    readDevtoolsSession,
    () => false,
  );

  useEffect(() => {
    if (flag === 'on') persistDevtoolsSession(true);
    if (flag === 'off') persistDevtoolsSession(false);
  }, [flag]);

  return resolveDevtoolsEnabled({ flag, remembered });
}
