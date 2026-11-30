import { lazy, Suspense } from 'react';
import { useDevtoolsEnabled } from '#apps/webapp/lib/devtools-enabled';

const AppDevtools = lazy(() => import('./app-devtools'));

export function DevtoolsGate() {
  const enabled = useDevtoolsEnabled();
  if (!enabled) return null;

  return (
    <Suspense fallback={null}>
      <AppDevtools />
    </Suspense>
  );
}
