import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';
import workspaceConfig from '../../vite.config.ts';

type ResolvedOxlintConfig = {
  options?: {
    typeAware?: boolean;
    typeCheck?: boolean;
  };
  plugins?: string[];
  rules?: Record<string, unknown>;
};

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isEnabledRuleSeverity = (entry: unknown): boolean => {
  const severity = Array.isArray(entry) ? entry[0] : entry;
  return (
    severity === 'error' ||
    severity === 'deny' ||
    severity === 'warn' ||
    severity === 1 ||
    severity === 2
  );
};

const loadResolvedOxlintConfig = (): ResolvedOxlintConfig => {
  const output = execFileSync('vp', ['lint', '--print-config'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const parsed: unknown = JSON.parse(output);
  if (!isRecord(parsed)) {
    throw new Error('Expected vp lint --print-config to return a JSON object');
  }
  return parsed;
};

describe('workspace oxlint configuration', () => {
  const resolved = loadResolvedOxlintConfig();

  it('keeps oxlint default plugins enabled alongside react', () => {
    expect(resolved.plugins).toEqual(
      expect.arrayContaining(['typescript', 'oxc', 'unicorn', 'react']),
    );
    expect(resolved.options).toMatchObject({
      typeAware: true,
      typeCheck: true,
    });
  });

  it('activates every enabled plugin-scoped rule configured in vite.config.ts', () => {
    const configuredRules = workspaceConfig.lint?.rules ?? {};
    const resolvedRules = resolved.rules ?? {};

    const enabledPluginRules = Object.entries(configuredRules)
      .filter(([name, config]) => name.includes('/') && isEnabledRuleSeverity(config))
      .map(([name]) => name);

    expect(enabledPluginRules).toContain('typescript/no-floating-promises');

    for (const ruleName of enabledPluginRules) {
      expect(
        isEnabledRuleSeverity(resolvedRules[ruleName]),
        `Rule "${ruleName}" is enabled in vite.config.ts but inactive in vp lint --print-config; ensure its plugin is included in lint.plugins`,
      ).toBe(true);
    }
  });

  it('enforces type-aware TypeScript correctness rules', () => {
    const resolvedRules = resolved.rules ?? {};

    expect(resolvedRules['typescript/no-floating-promises']).toBe('deny');
    expect(resolvedRules['typescript/await-thenable']).toBe('deny');
    expect(resolvedRules['typescript/no-base-to-string']).toBe('deny');
    expect(resolvedRules['typescript/require-array-sort-compare']).toBe('deny');
    expect(resolvedRules['typescript/restrict-template-expressions']).toBe('deny');
  });
});
