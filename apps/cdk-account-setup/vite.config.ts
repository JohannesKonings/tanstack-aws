import { defineConfig } from 'vite-plus';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.git/**', 'cdk.out/**'],
    // CDK template synthesis exceeds Vitest's 5s default when the workspace runs in parallel.
    testTimeout: 20_000,
  },
});
