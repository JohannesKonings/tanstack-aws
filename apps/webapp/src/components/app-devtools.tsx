import { AiDevtoolsPanel } from '@tanstack/react-ai-devtools';
import { TanStackDevtools } from '@tanstack/react-devtools';
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools';
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools';
import { serverFnNetworkPlugin } from 'tanstack-devtools-server-functions';
import StoreDevtools from '../lib/demo-store-devtools';

export default function AppDevtools() {
  return (
    <TanStackDevtools
      config={{
        position: 'bottom-right',
      }}
      plugins={[
        {
          name: 'Tanstack Router',
          render: <TanStackRouterDevtoolsPanel />,
        },
        {
          name: 'Tanstack Query',
          render: <ReactQueryDevtoolsPanel />,
        },
        StoreDevtools,
        {
          name: 'AI Devtools',
          render: <AiDevtoolsPanel />,
        },
        serverFnNetworkPlugin,
      ]}
    />
  );
}
