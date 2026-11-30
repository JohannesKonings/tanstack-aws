import { ExecuteStatementCommand } from '@aws-sdk/client-rds-data';
import { createStageDatabaseClient, readAuroraSettings } from './client.ts';

type StatementClient = {
  send: (command: ExecuteStatementCommand) => Promise<unknown>;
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
