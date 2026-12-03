import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { cdkDevServer } from '@tanstack-aws/cdk-vite-plugin';
import { devtools } from '@tanstack/devtools-vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite-plus';
import { webappServerOutputs } from '../../apps/cdk-app/lib/webapp-server-environment.ts';
import { WORKLOAD_REGION } from '../../lib/workload-region.ts';
import { routerCoreSerovalCompat } from '../../tooling/vite/router-core-seroval-compat.ts';

const packageRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(packageRoot, '../..');

// Vitest resolves this config with command `serve` and mode `test`.
// `tanstackStart()` compiles that run and leaves its dev server out.
// CDK stack lookup and Nitro still configure the dev server, so they stay
// off only for that Vitest load. `vite dev --mode test` does not set VITEST.
const isVitestRun = (env: { command: string; mode: string }): boolean =>
  env.command === 'serve' && env.mode === 'test' && Boolean(process.env.VITEST);

export default defineConfig((env) => {
  const vitest = isVitestRun(env);

  return {
    root: packageRoot,
    publicDir: path.join(repoRoot, 'public'),
    plugins: [
      devtools({
        // Ship the devtools shell in production. DevtoolsGate mounts it only
        // when the `devtools` query param asks for it.
        removeDevtoolsOnBuild: false,
      }),
      routerCoreSerovalCompat(),
      ...(vitest
        ? []
        : [cdkDevServer({ awsRegion: WORKLOAD_REGION, outputs: webappServerOutputs })]),
      // preset `node` is a stand-in until https://github.com/nitrojs/nitro/pull/4777 ships
      // `aws-lambda-web`. Then switch preset to `aws-lambda-web` and delete the entry shim.
      ...(vitest
        ? []
        : [
            nitro({
              preset: 'node',
              output: {
                dir: path.join(packageRoot, '.output'),
              },
            }),
          ]),
      tailwindcss(),
      tanstackStart({
        importProtection: {
          behavior: 'error',
        },
      }),
      viteReact({ compiler: true }),
    ],
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'server',
            environment: 'node',
            include: ['src/**/*.{test,spec}.{ts,tsx}'],
            exclude: [
              '**/node_modules/**',
              '**/.git/**',
              '.output/**',
              '.nitro/**',
              '.tanstack/**',
            ],
          },
        },
      ],
    },
  };
});
