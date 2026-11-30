import { Duration, Tags, Validations } from 'aws-cdk-lib';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Code, Function, Runtime, Tracing } from 'aws-cdk-lib/aws-lambda';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { TIMEOUT_IN_SECONDS } from '../../../../lib/sse-stream-timeout.ts';
import { accountKeyDecryptStatement } from '../account-key-decrypt.ts';
import {
  reservedConcurrentExecutionsForStage,
  WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS,
} from '../lambda-reserved-concurrency.ts';
import { repoPath } from '../repo-root.ts';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';

type WebappServerProps = {
  appStage: string;
  environment: WebappServerEnvironment;
  serverAssetPath?: string;
};
export class WebappServer extends Construct {
  readonly webappServer: Function;

  constructor(scope: Construct, id: string, props: WebappServerProps) {
    super(scope, id);

    const { appStage, environment, serverAssetPath = '.output/server' } = props;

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

    this.webappServer.addToRolePolicy(
      new PolicyStatement({
        actions: [
          'rds-data:ExecuteStatement',
          'rds-data:BatchExecuteStatement',
          'rds-data:BeginTransaction',
          'rds-data:CommitTransaction',
          'rds-data:RollbackTransaction',
        ],
        effect: Effect.ALLOW,
        resources: [environment.AURORA_CLUSTER_ARN],
      }),
    );

    const auroraSecret = Secret.fromSecretCompleteArn(
      this,
      'AuroraSecret',
      environment.AURORA_SECRET_ARN,
    );
    auroraSecret.grantRead(this.webappServer);
    this.webappServer.addToRolePolicy(accountKeyDecryptStatement(this));
    Tags.of(this.webappServer).add('IsWebAppServer', 'true');

    this.webappServer.addToRolePolicy(
      new PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        effect: Effect.ALLOW,
        resources: ['*'],
      }),
    );

    this.webappServer.addToRolePolicy(
      new PolicyStatement({
        actions: ['cloudwatch:GetMetricStatistics', 'cloudwatch:ListMetrics'],
        effect: Effect.ALLOW,
        resources: ['*'],
      }),
    );

    Validations.of(this.webappServer).acknowledge(
      {
        id: 'AwsSolutions-IAM5',
        reason:
          'Bedrock InvokeModel requires *; model ARNs are dynamic. CloudWatch ListMetrics/GetMetricStatistics require * per AWS API design. DynamoDB GSI uses table/index ARN patterns. Decrypt is limited to the alias/account key by kms:ResourceAliases.',
      },
      {
        id: 'AwsSolutions-IAM4',
        reason:
          'Lambda uses AWS managed policies; replacing with custom policies adds operational overhead for marginal security gain.',
      },
      {
        id: 'Serverless-LambdaDLQ',
        reason: 'DLQ adds cost and complexity; application has retry and error handling.',
      },
    );
  }
}
