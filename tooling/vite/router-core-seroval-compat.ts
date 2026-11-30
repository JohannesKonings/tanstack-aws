import type { Plugin } from 'vite';

const DEVTOOLS_PACKAGE = 'tanstack-devtools-server-functions';

/**
 * `tanstack-devtools-server-functions@1.0.3` reads `defaultSerovalPlugins` from
 * the `@tanstack/router-core` namespace. Router-core 1.171 exports that value
 * from `@tanstack/router-core/ssr/client` only, and the namespace fallback
 * makes Rolldown warn. The client export is the one this version should use.
 */
export function routerCoreSerovalCompat(): Plugin {
  return {
    name: 'tanstack-aws-router-core-seroval-compat',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes(DEVTOOLS_PACKAGE) || !code.includes('routerCore.defaultSerovalPlugins')) {
        return null;
      }

      return code
        .replace("import * as routerCore from '@tanstack/router-core';\n", '')
        .replace(
          'routerCoreSsrClient.defaultSerovalPlugins ?? routerCore.defaultSerovalPlugins ?? []',
          'routerCoreSsrClient.defaultSerovalPlugins ?? []',
        );
    },
  };
}
