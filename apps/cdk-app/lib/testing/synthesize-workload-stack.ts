import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCdkApp } from '../cdk-app.ts';
import { repoPath } from '../repo-root.ts';
import { TanstackAwsStack } from '../tanstack-aws.ts';

const ensureAssetDir = (relativePath: string): void => {
  const directory = repoPath(relativePath);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'placeholder.txt'), 'placeholder');
};

const templates = new Map<string, unknown>();

/** Synthesize the workload stack once per stage. Asset dirs are placeholders, not a real build. */
export const synthesizeWorkloadStack = (appStage: string): unknown => {
  const cached = templates.get(appStage);
  if (cached !== undefined) {
    return cached;
  }

  for (const assetPath of [
    '.output/server',
    '.output/public',
    'apps/webapp-admin/.output/server',
    'apps/webapp-admin/.output/public',
  ]) {
    ensureAssetDir(assetPath);
  }

  const app = createCdkApp();
  const stack = new TanstackAwsStack(app, `TanstackAwsStack-${appStage}`, {
    appStage,
    env: { account: '123456789012', region: 'us-east-2' },
  });
  const template = app.synth().getStackByName(stack.stackName).template;
  templates.set(appStage, template);
  return template;
};
