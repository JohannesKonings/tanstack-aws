import { defineWorkspaceConfig } from '@jaykingson/vite-plus-base';
import {
  accountSetupImportBoundaries,
  applicationImportBoundaries,
  authPackageImportBoundaries,
  cdkAppImportBoundaries,
  webappAdminImportBoundaries,
  webappImportBoundaries,
  webappViteConfigImportBoundaries,
} from './tooling/lint/import-boundaries.ts';

export default defineWorkspaceConfig({
  run: {
    tasks: {
      'drizzle-kit:generate': {
        cache: false,
        command: 'vpx packages/aurora/src/cli/drizzle-kit.ts generate',
      },
      'drizzle-kit:migrate': {
        cache: false,
        command: 'vpx packages/aurora/src/cli/drizzle-kit.ts migrate',
      },
      'drizzle-kit:studio': {
        cache: false,
        command: 'vpx packages/aurora/src/cli/drizzle-kit.ts studio',
      },
      'db-aurora:seed': {
        cache: false,
        command: 'vpx packages/aurora/src/cli/seed-persons.ts',
      },
      'docs-diagrams:blocks': {
        cache: false,
        command: 'node tooling/docs-diagrams/cli.ts blocks',
      },
      'docs-diagrams:check': {
        cache: false,
        command: 'node tooling/docs-diagrams/cli.ts check',
      },
      'docs-diagrams:index': {
        cache: false,
        command: 'node tooling/docs-diagrams/cli.ts index',
      },
      // APP_STAGE changes public/robots.txt. File tracking does not see env reads.
      'generate:robots': {
        command: 'node scripts/generate-robots-txt.ts',
        cache: {
          env: ['APP_STAGE'],
        },
      },
      // Cached. Runs robots, the webapp build, then asset sync.
      'webapp:build': {
        command: 'vp build apps/webapp && node scripts/sync-public-assets.ts',
        dependsOn: ['generate:robots'],
      },
      // index.js is the Lambda Web Function entry. The server package.json marks that output as ESM.
      'webapp-admin:build': {
        command:
          'vp build apps/webapp-admin && node scripts/sync-public-assets.ts apps/webapp-admin/.output/public/assets && node apps/webapp-admin/scripts/install-lambda-web-entry.js',
      },
      // cache: false keeps AWS credential env vars. Cached package scripts drop them.
      // Both webapp builds run first and keep their own cache.
      'cdk:app': {
        cache: false,
        command: 'vp -C apps/cdk-app exec -- varlock run -- cdk',
        dependsOn: ['webapp:build', 'webapp-admin:build'],
      },
      'cdk:account': {
        cache: false,
        command: 'vp -C apps/cdk-account-setup exec -- varlock run -- cdk',
      },
    },
  },
  bingo: {
    blockPackageJson: {
      name: 'tanstack-aws',
    },
    blockAgentSkills: {
      glossaryMap: {
        root: {
          glossary: 'GLOSSARY.md',
          adr: 'docs/adr',
        },
        'cdk-account-setup': {
          glossary: 'apps/cdk-account-setup/GLOSSARY.md',
          adr: 'docs/adr',
        },
        'cdk-app': {
          glossary: 'GLOSSARY.md',
          adr: 'docs/adr',
        },
        'tanstack-ds': {
          glossary: 'packages/tanstack-ds/GLOSSARY.md',
          adr: 'docs/adr',
        },
        webapp: {
          glossary: 'GLOSSARY.md',
          adr: 'docs/adr',
        },
        'webapp-admin': {
          glossary: 'GLOSSARY.md',
          adr: 'docs/adr',
        },
      },
    },
  },
  experimental: {
    bundledDev: false,
  },
  server: {
    forwardConsole: {
      unhandledErrors: true,
      logLevels: ['error', 'warn'],
    },
  },
  lint: {
    ignorePatterns: [
      'dist/**',
      '.output/**',
      '.nitro/**',
      '.tanstack/**',
      'cdk.out/**',
      'apps/webapp/src/routeTree.gen.ts',
      'apps/webapp-admin/src/routeTree.gen.ts',
      'packages/auth/src/schema.ts',
      'packages/tanstack-ds/registry/**/*.tsx',
    ],
    categories: {
      correctness: 'error',
      perf: 'warn',
      style: 'off',
    },
    plugins: ['typescript', 'oxc', 'unicorn', 'react'],
    rules: {
      'capitalized-comments': 'off',
      'func-style': 'off',
      'id-length': 'off',
      'init-declarations': 'off',
      'max-statements': 'off',
      'no-console': 'off',
      'no-magic-numbers': 'off',
      'no-ternary': 'off',
      'prefer-destructuring': 'off',
      'react/jsx-max-depth': 'off',
      'react/jsx-props-no-spreading': 'off',
      'react/no-array-index-key': 'off',
      'sort-imports': [
        'error',
        {
          ignoreDeclarationSort: true,
          ignoreMemberSort: false,
          ignoreCase: true,
          memberSyntaxSortOrder: ['none', 'all', 'multiple', 'single'],
          allowSeparatedGroups: true,
        },
      ],
      'sort-keys': 'off',
      'typescript/no-floating-promises': 'error',
    },
    overrides: [
      accountSetupImportBoundaries,
      applicationImportBoundaries,
      authPackageImportBoundaries,
      cdkAppImportBoundaries,
      webappAdminImportBoundaries,
      webappImportBoundaries,
      webappViteConfigImportBoundaries,
    ],
  },
  fmt: {
    ignorePatterns: [
      '.output/**',
      '.nitro/**',
      '.tanstack/**',
      'cdk.out/**',
      'packages/tanstack-ds/public/r/**',
      'apps/webapp/src/routeTree.gen.ts',
      'apps/webapp-admin/src/routeTree.gen.ts',
      'packages/auth/src/schema.ts',
      '.agents/skills/diagram-design/**',
      'docs/diagrams/**',
      'docs/posters/**',
    ],
    singleQuote: true,
    experimentalSortImports: {
      ignoreCase: true,
      newlinesBetween: false,
      order: 'asc',
    },
  },
  test: {
    environment: 'node',
    include: [
      'tooling/**/*.{test,spec}.{ts,tsx}',
      'lib/**/*.{test,spec}.{ts,tsx}',
      'src/lambda/**/*.{test,spec}.ts',
    ],
    exclude: [
      '**/node_modules/**',
      '**/.git/**',
      '.output/**',
      '.nitro/**',
      '.tanstack/**',
      'cdk.out/**',
      'dist/**',
    ],
  },
});
