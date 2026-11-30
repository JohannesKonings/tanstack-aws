import { Tags, Validations } from 'aws-cdk-lib';
import { Effect, type IGrantable, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct, IConstruct } from 'constructs';
import { accountKeyDecryptStatement } from '../account-key-decrypt.ts';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';

/** Event `Function` and web `WebFunction` both accept these grants. */
type WebappServerPermissionTarget = IGrantable &
  IConstruct & {
    addToRolePolicy(statement: PolicyStatement): void;
  };

/**
 * `workload` is the public webapp: Aurora, Bedrock, and CloudWatch.
 * The caller grants DynamoDB. `aurora` is admin: Data API, the database secret,
 * and the account key only.
 */
export type WebappServerGrants = 'aurora' | 'workload';

export const addWebappServerPermissions = (
  scope: Construct,
  fn: WebappServerPermissionTarget,
  environment: WebappServerEnvironment,
  grants: WebappServerGrants = 'workload',
): void => {
  fn.addToRolePolicy(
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
    scope,
    'AuroraSecret',
    environment.AURORA_SECRET_ARN,
  );
  auroraSecret.grantRead(fn);
  fn.addToRolePolicy(accountKeyDecryptStatement(scope));
  Tags.of(fn).add('IsWebAppServer', 'true');

  if (grants === 'workload') {
    fn.addToRolePolicy(
      new PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        effect: Effect.ALLOW,
        resources: ['*'],
      }),
    );

    fn.addToRolePolicy(
      new PolicyStatement({
        actions: ['cloudwatch:GetMetricStatistics', 'cloudwatch:ListMetrics'],
        effect: Effect.ALLOW,
        resources: ['*'],
      }),
    );
  }

  Validations.of(fn).acknowledge(
    {
      id: 'AwsSolutions-IAM5',
      reason:
        grants === 'aurora'
          ? 'Decrypt is limited to the alias/account key by kms:ResourceAliases. The key id is a wildcard because the alias target is resolved at request time.'
          : 'Bedrock InvokeModel requires *; model ARNs are dynamic. CloudWatch ListMetrics/GetMetricStatistics require * per AWS API design. DynamoDB GSI uses table/index ARN patterns. Decrypt is limited to the alias/account key by kms:ResourceAliases.',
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
};
