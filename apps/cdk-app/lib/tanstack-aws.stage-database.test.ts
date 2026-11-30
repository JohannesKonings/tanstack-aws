import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { createCdkApp } from './cdk-app.ts';
import { webFunctionNameWithStage } from './constructs/WebappServerWebFunction.ts';
import { repoPath } from './repo-root.ts';
import { TanstackAwsStack } from './tanstack-aws.ts';

const ensureAssetDir = (relativePath: string): void => {
  const directory = repoPath(relativePath);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'placeholder.txt'), 'placeholder');
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

let workloadTemplate: unknown;

const synthesizeWorkloadStack = (): unknown => {
  if (workloadTemplate !== undefined) {
    return workloadTemplate;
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
  const stack = new TanstackAwsStack(app, 'TanstackAwsStack-feature-checkout', {
    appStage: 'feature-checkout',
    env: { account: '123456789012', region: 'us-east-2' },
  });
  workloadTemplate = app.synth().getStackByName(stack.stackName).template;
  return workloadTemplate;
};

const webFunctionName = (template: unknown): string => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    throw new Error('Synthesized template has no Resources');
  }

  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource) || resource.Type !== 'AWS::Lambda::WebFunction') {
      continue;
    }
    if (!isRecord(resource.Properties) || typeof resource.Properties.FunctionName !== 'string') {
      throw new Error('Web function is missing FunctionName');
    }
    return resource.Properties.FunctionName;
  }

  throw new Error('Synthesized template has no web function');
};

const environmentVariables = (
  resource: Record<string, unknown>,
): Record<string, unknown> | undefined => {
  if (!isRecord(resource.Properties)) {
    return undefined;
  }

  if (resource.Type === 'AWS::Lambda::Function') {
    const environment = resource.Properties.Environment;
    if (isRecord(environment) && isRecord(environment.Variables)) {
      return environment.Variables;
    }
  }

  if (resource.Type === 'AWS::Lambda::WebFunctionRevision') {
    const serviceConfig = resource.Properties.ServiceConfig;
    if (isRecord(serviceConfig) && isRecord(serviceConfig.EnvironmentVariables)) {
      return serviceConfig.EnvironmentVariables;
    }
  }

  return undefined;
};

const auroraEnvironments = (template: unknown): Record<string, unknown>[] => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    throw new Error('Synthesized template has no Resources');
  }

  const environments: Record<string, unknown>[] = [];
  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource)) {
      continue;
    }
    const variables = environmentVariables(resource);
    if (!variables || !('AURORA_CLUSTER_ARN' in variables)) {
      continue;
    }
    environments.push(variables);
  }
  return environments;
};

const outputValue = (template: unknown, name: string): unknown => {
  if (!isRecord(template) || !isRecord(template.Outputs)) {
    throw new Error('Synthesized template has no Outputs');
  }
  const output = template.Outputs[name];
  if (!isRecord(output) || !('Value' in output)) {
    throw new Error(`Missing stack output ${name}`);
  }
  return output.Value;
};

describe('Workload stack stage database', () => {
  it('gives both workload frontends the stage database connection and exports it', () => {
    const template = synthesizeWorkloadStack();
    const environments = auroraEnvironments(template);

    expect(environments).toHaveLength(2);
    for (const environment of environments) {
      expect(environment.AURORA_DATABASE_NAME).toBe('feature_checkout');
      expect(environment.AURORA_SCHEMA).toBe('default');
      expect(environment.AURORA_CLUSTER_ARN).toEqual(outputValue(template, 'AuroraClusterArn'));
      expect(environment.AURORA_SECRET_ARN).toEqual(outputValue(template, 'AuroraSecretArn'));
    }
    expect(outputValue(template, 'AuroraDatabaseName')).toBe('feature_checkout');
    expect(outputValue(template, 'AuroraSchema')).toBe('default');
  }, 180_000);

  it('names the web function with the stage, like the event function stack prefix', () => {
    expect(webFunctionName(synthesizeWorkloadStack())).toBe(
      'TanstackAwsStack-feature-checkout-webapp-admin',
    );
  }, 180_000);

  it('keeps a different suffix off the admin web function name', () => {
    const stackName = 'TanstackAwsStack-feature-checkout';
    const adminName = 'TanstackAwsStack-feature-checkout-webapp-admin';

    expect(webFunctionNameWithStage(stackName, '-webapp-admin')).toBe(adminName);
    expect(webFunctionNameWithStage(stackName, '-reports')).toBe(
      'TanstackAwsStack-feature-checkout-reports',
    );
    expect(webFunctionNameWithStage(stackName, '-reports')).not.toBe(adminName);
    expect(webFunctionNameWithStage('T'.repeat(80), '-webapp-admin').length).toBeLessThanOrEqual(
      64,
    );
  });
});
