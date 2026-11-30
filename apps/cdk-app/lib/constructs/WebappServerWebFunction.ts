import { Duration, Stack, Tags, Validations } from 'aws-cdk-lib';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Alias } from 'aws-cdk-lib/aws-kms';
import {
  SingletonFunction,
  WebFunction,
  WebFunctionAuthType,
  WebFunctionCode,
  WebFunctionRuntime,
} from 'aws-cdk-lib/aws-lambda';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import { Construct, type IConstruct } from 'constructs';
import { TIMEOUT_IN_SECONDS } from '../../../../lib/sse-stream-timeout.ts';
import { accountKeyDecryptStatement } from '../account-key-decrypt.ts';
import { repoPath } from '../repo-root.ts';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';

type WebappServerWebFunctionProps = {
  environment: WebappServerEnvironment;
  serverAssetPath?: string;
};
export class WebappServerWebFunction extends Construct {
  readonly webappServer: WebFunction;

  constructor(scope: Construct, id: string, props: WebappServerWebFunctionProps) {
    super(scope, id);

    const { environment, serverAssetPath = '.output/server' } = props;

    // The CDK-managed code bucket enables auto-delete itself. Ephemeral stages also apply
    // BucketAutoDeleteObjects to every bucket, and that second apply fails synthesis.
    const codeBucket = new Bucket(this, 'CodeBucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
    });
    Validations.of(codeBucket).acknowledge({
      id: 'AwsSolutions-S1',
      reason: 'Code bucket is read by the Lambda service during sandbox start, not by clients.',
    });

    this.webappServer = new WebFunction(this, 'WebappServer', {
      code: WebFunctionCode.fromAssetToProvidedBucket(codeBucket, repoPath(serverAssetPath)),
      // The generated name is 40 characters and keeps the path ends, which drops the
      // stage from the stack name. Event functions keep it via the stack-name prefix.
      webFunctionName: webFunctionNameWithStage(Stack.of(this).stackName),
      // Default entry is index.js. That Nitro node shim reads AWS_LAMBDA_HTTP_ENDPOINT,
      // then starts the generated server at index.mjs. Do not set entryPoint.
      runtime: WebFunctionRuntime.NODEJS_24_X,
      // oxlint-disable-next-line no-magic-numbers
      timeout: Duration.seconds(TIMEOUT_IN_SECONDS),
      // timeout: Duration.seconds(60),
      environment,
      // tracing: Tracing.ACTIVE,
      defaultEndpointAuth: WebFunctionAuthType.IAM_AUTH,
      // defaultEndpoint: {

      // }
    });
    grantCodeCopyBootstrapDecrypt(this.webappServer);
    acknowledgeCodeCopyHandler(this);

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

const WEB_FUNCTION_NAME_LIMIT = 64;
const WEB_FUNCTION_NAME_SUFFIX = '-webapp-admin';

/** Stack name already includes the stage, matching the event function's physical name. */
const webFunctionNameWithStage = (stackName: string): string => {
  const prefixBudget = WEB_FUNCTION_NAME_LIMIT - WEB_FUNCTION_NAME_SUFFIX.length;
  const prefix = stackName.slice(0, prefixBudget).replace(/-+$/g, '');
  return `${prefix}${WEB_FUNCTION_NAME_SUFFIX}`;
};

/** The staged zip is encrypted with the CDK bootstrap key. The copy role must decrypt it. */
const grantCodeCopyBootstrapDecrypt = (webFunction: WebFunction): void => {
  const copy = webFunction.node.children.find((child) => child.node.id.startsWith('CodeCopy'));
  const handler = copy?.node.tryFindChild('CustomResourceHandler');
  if (!(handler instanceof SingletonFunction) || !handler.role) {
    throw new Error('Expected the web function code copy handler role.');
  }

  Alias.fromAliasName(webFunction, 'CdkBootstrapKeyAlias', 'alias/cdk-bootstrap-key').grantDecrypt(
    handler.role,
  );
};

/** The code-copy handler is a stack-level custom resource owned by aws-cdk-lib. */
const acknowledgeCodeCopyHandler = (scope: IConstruct): void => {
  for (const child of Stack.of(scope).node.children) {
    if (!child.node.id.startsWith('Custom::S3ObjectCopy')) {
      continue;
    }

    Validations.of(child).acknowledge(
      {
        id: 'AwsSolutions-L1',
        reason:
          'Web function code copy uses the framework-managed Lambda runtime from aws-cdk-lib.',
      },
      {
        id: 'AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole]',
        reason: 'Code copy handler uses the AWS managed basic execution role from aws-cdk-lib.',
      },
      {
        id: 'AwsSolutions-IAM5',
        reason:
          'Code copy reads the CDK asset object and writes versioned objects under web-function/ in the code bucket.',
      },
      {
        id: 'Serverless-LambdaDefaultMemorySize',
        reason: 'Code copy runs once per deployment; the framework default memory is sufficient.',
      },
      {
        id: 'Serverless-LambdaDLQ',
        reason: 'CloudFormation deployment events capture code-copy custom resource failures.',
      },
      {
        id: 'Serverless-LambdaLatestVersion',
        reason: 'Code copy runtime is owned by aws-cdk-lib, not application code.',
      },
      {
        id: 'Serverless-LambdaTracing',
        reason: 'Code copy runs only during deployment; active tracing is optional.',
      },
    );
  }
};
