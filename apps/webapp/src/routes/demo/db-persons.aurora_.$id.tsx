import { AuroraWakeToast, useAuroraWakeRetry } from '@tanstack-aws/aurora/wake';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { AuroraPersonDetail } from '#apps/webapp/aurora-persons/detail.tsx';
import {
  auroraPersonDetailQuery,
  auroraPersonDetailQueryKey,
  getAuroraPersonDetail,
} from '#apps/webapp/aurora-persons/server.ts';
import { Button } from '#apps/webapp/components/ui/button';

export const Route = createFileRoute('/demo/db-persons/aurora_/$id')({
  loader: ({ context, params }) =>
    context.queryClient.prefetchQuery(
      auroraPersonDetailQuery(params.id, () =>
        getAuroraPersonDetail({ data: { personId: params.id } }),
      ),
    ),
  component: AuroraPersonPage,
});

function AuroraPersonPage() {
  const queryClient = useQueryClient();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const getPerson = useServerFn(getAuroraPersonDetail);
  const readPerson = () => getPerson({ data: { personId: id } });
  const personQuery = useQuery(auroraPersonDetailQuery(id, readPerson));
  const [wakeTimedOut, setWakeTimedOut] = useState(false);
  const wake = useAuroraWakeRetry(personQuery.data?.status, readPerson, (result) => {
    if (result.status === 'waking') {
      setWakeTimedOut(true);
      return;
    }
    setWakeTimedOut(false);
    queryClient.setQueryData(auroraPersonDetailQueryKey(id), result);
  });
  const leave = () => {
    void navigate({ to: '/demo/db-persons/aurora' });
  };

  return (
    <div className="min-h-screen bg-background-default p-4 text-text-primary md:p-6 lg:p-8">
      <div className="mb-6">
        <Button as={Link} to="/demo/db-persons/aurora" variant="link">
          ← Aurora persons
        </Button>
      </div>

      <AuroraWakeToast open={wake.waking && !wakeTimedOut} />
      {personQuery.isPending ? <p className="text-text-secondary">Loading person…</p> : null}
      {wakeTimedOut ? (
        <p className="text-ds-terracotta-400" role="alert">
          The database is still waking up. Try again in a moment.
        </p>
      ) : null}
      {personQuery.isError ? (
        <p className="text-ds-terracotta-400" role="alert">
          Aurora person could not be loaded.
        </p>
      ) : null}
      {personQuery.data?.status === 'configuration-error' ? (
        <p className="text-ds-terracotta-400" role="alert">
          Aurora settings are missing. Aurora persons are unavailable.
        </p>
      ) : null}
      {personQuery.data?.status === 'missing' ? (
        <p className="text-text-secondary">This person is no longer available.</p>
      ) : null}
      {personQuery.data?.status === 'ready' ? (
        <AuroraPersonDetail
          person={personQuery.data.person}
          addresses={personQuery.data.addresses}
          contacts={personQuery.data.contacts}
          bankAccounts={personQuery.data.bankAccounts}
          employments={personQuery.data.employments}
          onClose={leave}
        />
      ) : null}
    </div>
  );
}
