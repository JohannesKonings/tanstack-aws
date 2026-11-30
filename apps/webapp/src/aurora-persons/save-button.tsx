import { auroraWriteControl } from '@tanstack-aws/aurora/aurora-wake';
import type { ReactNode } from 'react';
import { Button } from '#apps/webapp/components/ui/button';

export const DatabaseWakeSubmit = ({
  children,
  loading,
  waking,
}: {
  children: ReactNode;
  loading?: boolean;
  waking?: boolean;
}) => {
  const control = auroraWriteControl(!waking);
  return (
    <div className="flex flex-col items-start gap-1">
      {control.waitingLabel ? (
        <p className="text-sm text-text-secondary" role="status">
          {control.waitingLabel}
        </p>
      ) : null}
      <Button type="submit" disabled={Boolean(loading) || control.disabled}>
        {children}
      </Button>
    </div>
  );
};
