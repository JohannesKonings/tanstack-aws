import { auroraQueryEnabled } from '@tanstack-aws/aurora/aurora-wake';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import { Route as AuroraListRoute } from '../routes/demo/db-persons.aurora.tsx';
import { Route as AuroraDetailRoute } from '../routes/demo/db-persons.aurora_.$id.tsx';

const Shell = () => {
  const query = useQuery({
    enabled: auroraQueryEnabled(true),
    queryFn: () => {
      throw new Error('Aurora should not be called while rendering the shell');
    },
    queryKey: ['aurora-shell'],
  });

  return (
    <main>
      <h1>Aurora persons</h1>
      {query.isPending ? <p>Loading Aurora persons…</p> : null}
    </main>
  );
};

describe('Aurora page shell', () => {
  it('renders the shell without waiting for the database', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Shell />
      </QueryClientProvider>,
    );

    expect(html).toContain('Aurora persons');
    expect(html).toContain('Loading Aurora persons…');
    expect(AuroraListRoute.options.loader).toBeUndefined();
    expect(AuroraDetailRoute.options.loader).toBeUndefined();
  });
});
