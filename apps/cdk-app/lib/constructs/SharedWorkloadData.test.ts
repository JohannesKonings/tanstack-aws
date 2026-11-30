import { App, Stack } from 'aws-cdk-lib';
import { describe, expect, it } from 'vite-plus/test';
import { createCdkApp } from '../cdk-app.ts';
import { SharedWorkloadData } from './SharedWorkloadData.ts';

const stageDatabaseLifecycleLogicalIds = [
  'SharedWorkloadDataStageDatabaseLifecycleFE26ACE7',
  'SharedWorkloadDataStageDatabaseLifecycleHandler44BC85B2',
  'SharedWorkloadDataStageDatabaseLifecycleHandlerLogGroupD7138760',
  'SharedWorkloadDataStageDatabaseLifecycleHandlerServiceRole5D76EB47',
  'SharedWorkloadDataStageDatabaseLifecycleHandlerServiceRoleDefaultPolicyAEF95E06',
  'SharedWorkloadDataStageDatabaseLifecycleProviderframeworkonEvent21FAA5EA',
  'SharedWorkloadDataStageDatabaseLifecycleProviderframeworkonEventLogGroup60647968',
  'SharedWorkloadDataStageDatabaseLifecycleProviderframeworkonEventServiceRole0D97F7EA',
  'SharedWorkloadDataStageDatabaseLifecycleProviderframeworkonEventServiceRoleDefaultPolicyB7E02C41',
];

const pinnedLogicalIds = [
  'WebappDatabasePersonsE2E33589',
  'WebappDatabaseTodos39DA962E',
  'WebappEventsTableEventsC49DFB5F',
  'WebappStreamToEventsProcessor21303591',
  'WebappStreamToEventsProcessorDynamoDBEventSourceTanstackAwsStackmainWebappDatabasePersonsB9F7D887328F8082',
  'WebappStreamToEventsProcessorLogGroup94729C40',
  'WebappStreamToEventsProcessorServiceRole48848DFA',
  'WebappStreamToEventsProcessorServiceRoleDefaultPolicyB4B3285F',
];

const resourceKeys = (template: unknown): string[] => {
  if (typeof template !== 'object' || template === null) {
    throw new Error('Synthesized template was not an object');
  }

  const resources = Reflect.get(template, 'Resources');
  if (typeof resources !== 'object' || resources === null) {
    throw new Error('Synthesized template has no Resources');
  }

  return Object.keys(resources);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const dropDatabaseOnDelete = (template: unknown): string => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    throw new Error('Synthesized template has no Resources');
  }

  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource) || resource.Type !== 'AWS::CloudFormation::CustomResource') {
      continue;
    }
    if (!isRecord(resource.Properties)) {
      continue;
    }
    const drop = resource.Properties.dropDatabaseOnDelete;
    if (typeof drop === 'string') {
      return drop;
    }
  }

  throw new Error('Stage database lifecycle custom resource is missing dropDatabaseOnDelete');
};

const synthesizeSharedData = (app: App, appStage: string, stackId?: string): unknown => {
  const stack = new Stack(app, stackId ?? `TanstackAwsStack-${appStage}`, {
    env: { account: '123456789012', region: 'us-east-2' },
  });
  new SharedWorkloadData(stack, 'SharedWorkloadData', { appStage });
  return app.synth().getStackByName(stack.stackName).template;
};

describe('SharedWorkloadData', () => {
  it('keeps the Webapp logical IDs and replaces the stage database lifecycle ids', () => {
    const template = synthesizeSharedData(createCdkApp(), 'dev', 'TanstackAwsStack-main');

    expect(resourceKeys(template).toSorted()).toEqual(
      [...pinnedLogicalIds, ...stageDatabaseLifecycleLogicalIds].toSorted(),
    );
  }, 120_000);

  it('drops the stage database only for ephemeral stages', () => {
    const app = createCdkApp();
    const stages = ['feature-checkout', 'dev', 'test', 'main', 'prod'] as const;
    for (const appStage of stages) {
      const stack = new Stack(app, `TanstackAwsStack-${appStage}`, {
        env: { account: '123456789012', region: 'us-east-2' },
      });
      new SharedWorkloadData(stack, 'SharedWorkloadData', { appStage });
    }
    const assembly = app.synth();
    const dropFor = (appStage: (typeof stages)[number]): string =>
      dropDatabaseOnDelete(assembly.getStackByName(`TanstackAwsStack-${appStage}`).template);

    expect(dropFor('feature-checkout')).toBe('true');
    expect(dropFor('dev')).toBe('true');
    expect(dropFor('test')).toBe('false');
    expect(dropFor('main')).toBe('false');
    expect(dropFor('prod')).toBe('false');
  }, 240_000);
});
