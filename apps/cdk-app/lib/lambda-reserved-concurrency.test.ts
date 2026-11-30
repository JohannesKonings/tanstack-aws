import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Stack } from 'aws-cdk-lib';
import { AttributeType, StreamViewType, Table } from 'aws-cdk-lib/aws-dynamodb';
import { describe, expect, it } from 'vite-plus/test';
import { createCdkApp } from './cdk-app.ts';
import { StreamToEventsProcessor } from './constructs/StreamToEventsProcessor.ts';
import { WebappServer } from './constructs/WebappServer.ts';
import { repoPath } from './repo-root.ts';
import type { WebappServerEnvironment } from './webapp-server-environment.ts';

const environment: WebappServerEnvironment = {
  AURORA_CLUSTER_ARN: 'arn:aws:rds:us-east-2:123456789012:cluster:shared',
  AURORA_DATABASE_NAME: 'stage',
  AURORA_SCHEMA: 'default',
  AURORA_SECRET_ARN: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:aurora-AbCdEf',
  DDB_PERSONS_TABLE_NAME: 'persons',
  DDB_TODOS_TABLE_NAME: 'todos',
  EVENTS_TABLE: 'events',
};

type Reservations = {
  reservedConcurrentExecutions: number[];
  total: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const readReservedConcurrentExecutions = (properties: Record<string, unknown>): number => {
  const reserved = properties.ReservedConcurrentExecutions;
  if (typeof reserved !== 'number') {
    throw new Error('Lambda function is missing ReservedConcurrentExecutions');
  }
  return reserved;
};

const reservationsFromTemplate = (template: unknown): Reservations => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    throw new Error('Synthesized template has no Resources');
  }

  const reservedConcurrentExecutions: number[] = [];

  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource) || resource.Type !== 'AWS::Lambda::Function') {
      continue;
    }
    if (!isRecord(resource.Properties)) {
      throw new Error('Lambda function is missing Properties');
    }

    reservedConcurrentExecutions.push(readReservedConcurrentExecutions(resource.Properties));
  }

  const total = reservedConcurrentExecutions.reduce((sum, value) => sum + value, 0);
  return {
    reservedConcurrentExecutions: reservedConcurrentExecutions.toSorted(
      (left, right) => left - right,
    ),
    total,
  };
};

/**
 * One workload stack: webapp server, webapp-admin server, and the stream processor.
 * Those are the Lambdas that reserve concurrency today.
 */
const synthesizeReservations = (appStage: string): Reservations => {
  const assetRoot = repoPath('apps/cdk-app/.tmp-webapp-server');
  mkdirSync(assetRoot, { recursive: true });
  const serverAssetDirectory = mkdtempSync(path.join(assetRoot, 'asset-'));
  const serverAssetPath = path.relative(repoPath(), serverAssetDirectory);
  try {
    writeFileSync(
      path.join(serverAssetDirectory, 'index.js'),
      'exports.handler = async () => ({ statusCode: 200 });\n',
    );

    const app = createCdkApp();
    const stack = new Stack(app, `TanstackAwsStack-${appStage}`, {
      env: { account: '123456789012', region: 'us-east-2' },
    });
    const persons = new Table(stack, 'Persons', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      stream: StreamViewType.NEW_AND_OLD_IMAGES,
    });
    const events = new Table(stack, 'Events', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
    });

    new WebappServer(stack, 'WebappServer', {
      appStage,
      environment,
      serverAssetPath,
    });
    new WebappServer(stack, 'WebappAdminServer', {
      appStage,
      environment,
      serverAssetPath,
    });
    new StreamToEventsProcessor(stack, 'StreamToEventsProcessor', {
      appStage,
      eventsTable: events,
      personsTable: persons,
    });

    return reservationsFromTemplate(app.synth().getStackByName(stack.stackName).template);
  } finally {
    rmSync(serverAssetDirectory, { recursive: true, force: true });
  }
};

describe('Lambda reserved concurrency', () => {
  it('reserves 5 executions for every Lambda on an ephemeral feature stack and keeps prod unchanged', () => {
    expect(synthesizeReservations('feature-checkout')).toEqual({
      reservedConcurrentExecutions: [5, 5, 5],
      total: 15,
    });
    expect(synthesizeReservations('feature-main')).toEqual({
      reservedConcurrentExecutions: [5, 5, 5],
      total: 15,
    });
    expect(synthesizeReservations('prod')).toEqual({
      reservedConcurrentExecutions: [10, 100, 100],
      total: 210,
    });
    expect(synthesizeReservations('test')).toEqual({
      reservedConcurrentExecutions: [10, 100, 100],
      total: 210,
    });
  }, 180_000);

  it('keeps main at the permanent reservations and treats the dev fallback as ephemeral', () => {
    expect(synthesizeReservations('main')).toEqual({
      reservedConcurrentExecutions: [10, 100, 100],
      total: 210,
    });
    expect(synthesizeReservations('dev')).toEqual({
      reservedConcurrentExecutions: [5, 5, 5],
      total: 15,
    });
  }, 180_000);
});
