import { ExecuteStatementCommand, RDSDataClient } from '@aws-sdk/client-rds-data';
import { WORKLOAD_REGION } from '../../../lib/workload-region.ts';
import { createStageDatabaseClient, readAuroraSettings } from './client.ts';
import { isDatabaseResumingError } from './database-resuming.ts';

type StatementClient = {
  send: (command: ExecuteStatementCommand) => Promise<unknown>;
};

const rawStageDatabaseClient = (env: NodeJS.ProcessEnv): RDSDataClient =>
  new RDSDataClient({
    region: env.AWS_REGION?.trim() || WORKLOAD_REGION,
  });

/**
 * One SELECT 1 with no retry. A paused cluster returns immediately and the
 * failed call is what starts the resume.
 */
export const probeStageDatabase = async (
  env: NodeJS.ProcessEnv = process.env,
  client: StatementClient = rawStageDatabaseClient(env),
): Promise<{ resumed: boolean }> => {
  const settings = readAuroraSettings(env);
  try {
    await client.send(
      new ExecuteStatementCommand({
        database: settings.databaseName,
        resourceArn: settings.clusterArn,
        secretArn: settings.secretArn,
        sql: 'SELECT 1',
      }),
    );
    return { resumed: false };
  } catch (error) {
    if (isDatabaseResumingError(error)) {
      return { resumed: true };
    }
    throw error;
  }
};

/** SELECT 1 through the resuming client so a page open starts the cluster. */
export const pingStageDatabase = async (
  env: NodeJS.ProcessEnv = process.env,
  client: StatementClient = createStageDatabaseClient(env),
): Promise<void> => {
  const settings = readAuroraSettings(env);
  await client.send(
    new ExecuteStatementCommand({
      database: settings.databaseName,
      resourceArn: settings.clusterArn,
      secretArn: settings.secretArn,
      sql: 'SELECT 1',
    }),
  );
};
