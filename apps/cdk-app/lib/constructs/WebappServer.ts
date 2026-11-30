import { Duration } from 'aws-cdk-lib';
import { Code, Function, Runtime, Tracing } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
import { TIMEOUT_IN_SECONDS } from '../../../../lib/sse-stream-timeout.ts';
import {
  reservedConcurrentExecutionsForStage,
  WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS,
} from '../lambda-reserved-concurrency.ts';
import { repoPath } from '../repo-root.ts';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';
import {
  addWebappServerPermissions,
  type WebappServerGrants,
} from './add-webapp-server-permissions.ts';

type WebappServerProps = {
  appStage: string;
  environment: WebappServerEnvironment;
  serverAssetPath?: string;
  serverGrants?: WebappServerGrants;
};
export class WebappServer extends Construct {
  readonly webappServer: Function;

  constructor(scope: Construct, id: string, props: WebappServerProps) {
    super(scope, id);

    const {
      appStage,
      environment,
      serverAssetPath = '.output/server',
      serverGrants = 'workload',
    } = props;

    this.webappServer = new Function(this, 'WebappServer', {
      code: Code.fromAsset(repoPath(serverAssetPath)),
      reservedConcurrentExecutions: reservedConcurrentExecutionsForStage(
        appStage,
        WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS,
      ),
      // functionName: PhysicalName.GENERATE_IF_NEEDED,
      handler: 'index.handler',
      memorySize: 2048,
      runtime: Runtime.NODEJS_26_X,
      // oxlint-disable-next-line no-magic-numbers
      timeout: Duration.seconds(TIMEOUT_IN_SECONDS),
      // timeout: Duration.seconds(60),
      environment,
      tracing: Tracing.ACTIVE,
    });

    addWebappServerPermissions(this, this.webappServer, environment, serverGrants);
  }
}
