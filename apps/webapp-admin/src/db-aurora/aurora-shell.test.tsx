import { auroraQueryEnabled } from '@tanstack-aws/aurora/aurora-wake';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import { Route } from '../routes/_auth/db-aurora.tsx';

const Shell = () => {
  const query = useQuery({
    enabled: auroraQueryEnabled(true),
    queryFn: () => {
      throw new Error('Aurora should not be called while rendering the shell');
    },
    queryKey: ['db-aurora', 'shell'],
  });

  return (
    <main>
      <h1>DB Aurora</h1>
      {query.isPending ? <p>Loading counts…</p> : null}
    </main>
  );
};

describe('DB Aurora page shell', () => {
  it('renders the shell without waiting for the database', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Shell />
      </QueryClientProvider>,
    );

    expect(html).toContain('DB Aurora');
    expect(html).toContain('Loading counts…');
    expect(Route.options.loader).toBeUndefined();
  });
});
