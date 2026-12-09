import { Duration, Stack, Validations } from 'aws-cdk-lib';
import { ManagedPolicy, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { Alias } from 'aws-cdk-lib/aws-kms';
import {
  WebFunction,
  WebFunctionAuthType,
  WebFunctionCode,
  WebFunctionRuntime,
} from 'aws-cdk-lib/aws-lambda';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { Construct, type IConstruct } from 'constructs';
import { ADMIN_REQUEST_TIMEOUT_SECONDS } from '../admin-request-timeout.ts';
import {
  webFunctionMaxEnvironmentsForStage,
  webFunctionRateLimitForStage,
} from '../lambda-reserved-concurrency.ts';
import { repoPath } from '../repo-root.ts';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';
import {
  addWebappServerPermissions,
  type WebappServerGrants,
} from './add-webapp-server-permissions.ts';

/** Previous code versions stay long enough for a rollback, then expire. Current versions stay. */
const CODE_BUCKET_NONCURRENT_VERSION_EXPIRATION_DAYS = 30;
/** Abandoned uploads are not a live revision. Abort them so they do not accumulate. */
const CODE_BUCKET_ABORT_INCOMPLETE_MULTIPART_DAYS = 7;

type WebappServerWebFunctionProps = {
  appStage: string;
  environment: WebappServerEnvironment;
  additionalEnvironment?: Record<string, string>;
  serverAssetPath?: string;
  serverGrants?: WebappServerGrants;
  /**
   * Appended to the stage-preserving stack-name prefix.
   * Both frontends share one stack, so each web function needs its own suffix.
   */
  webFunctionNameSuffix: string;
};
export class WebappServerWebFunction extends Construct {
  readonly webappServer: WebFunction;

  constructor(scope: Construct, id: string, props: WebappServerWebFunctionProps) {
    super(scope, id);

    const {
      additionalEnvironment,
      appStage,
      environment,
      serverAssetPath = '.output/server',
      serverGrants = 'workload',
      webFunctionNameSuffix,
    } = props;

    // The CDK-managed code bucket enables auto-delete itself. Ephemeral stages also apply
    // BucketAutoDeleteObjects to every bucket, and that second apply fails synthesis.
    // A revision pins the object version that was current when it was created. This rule
    // expires only noncurrent versions, so the version a live revision references stays.
    const codeBucket = new Bucket(this, 'CodeBucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      lifecycleRules: [
        {
          abortIncompleteMultipartUploadAfter: Duration.days(
            CODE_BUCKET_ABORT_INCOMPLETE_MULTIPART_DAYS,
          ),
          noncurrentVersionExpiration: Duration.days(
            CODE_BUCKET_NONCURRENT_VERSION_EXPIRATION_DAYS,
          ),
        },
      ],
    });
    Validations.of(codeBucket).acknowledge({
      id: 'AwsSolutions-S1',
      reason: 'Code bucket is read by the Lambda service during sandbox start, not by clients.',
    });

    // The copy handler needs CloudWatch Logs. Passing `role` skips the managed policy CDK would
    // attach to a role it creates itself. CDK still adds the S3 read/put/delete grants.
    const codeCopyRole = new Role(this, 'CodeCopyRole', {
      assumedBy: new ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });
    Alias.fromAliasName(this, 'CdkBootstrapKeyAlias', 'alias/cdk-bootstrap-key').grantDecrypt(
      codeCopyRole,
    );
    Validations.of(codeCopyRole).acknowledge(
      {
        id: 'AwsSolutions-IAM4',
        reason:
          'Code copy uses the AWS managed basic execution role so the handler can write CloudWatch logs. CDK skips that policy when a role is supplied.',
      },
      {
        id: 'AwsSolutions-IAM5',
        reason:
          'Code copy reads the CDK asset object and writes versioned objects under web-function/ in the code bucket. Decrypt is limited to alias/cdk-bootstrap-key.',
      },
    );

    this.webappServer = new WebFunction(this, 'WebappServer', {
      code: WebFunctionCode.fromAssetToProvidedBucket(codeBucket, repoPath(serverAssetPath), {
        copyOptions: { role: codeCopyRole },
      }),
      // The generated name is 40 characters and keeps the path ends, which drops the
      // stage from the stack name. Event functions keep it via the stack-name prefix.
      webFunctionName: webFunctionNameWithStage(Stack.of(this).stackName, webFunctionNameSuffix),
      // Default entry is index.js. That Nitro node shim reads AWS_LAMBDA_HTTP_ENDPOINT,
      // then starts the generated server at index.mjs. Do not set entryPoint.
      runtime: WebFunctionRuntime.of('nodejs26.x'),
      // aws-cdk-lib 2.278.0 WebFunction has no memorySize; the service default applies.
      // WebFunction has no reservedConcurrentExecutions. The endpoint cost cap is
      // maxEnvironments and rateLimit, varied by stage the way reserved concurrency is.
      // aws-cdk-lib 2.278.0 WebFunction has no tracing; telemetry config is logs only.
      // Admin only. The public webapp event function still uses TIMEOUT_IN_SECONDS.
      timeout: Duration.seconds(ADMIN_REQUEST_TIMEOUT_SECONDS),
      environment: { ...environment, ...additionalEnvironment },
      defaultEndpointAuth: WebFunctionAuthType.IAM_AUTH,
      defaultEndpoint: {
        maxEnvironments: webFunctionMaxEnvironmentsForStage(appStage),
        rateLimit: webFunctionRateLimitForStage(appStage),
      },
    });
    acknowledgeCodeCopyHandler(this);

    addWebappServerPermissions(this, this.webappServer, environment, serverGrants);
  }
}

const WEB_FUNCTION_NAME_LIMIT = 64;

/** Stack name already includes the stage, matching the event function's physical name. */
export const webFunctionNameWithStage = (stackName: string, nameSuffix: string): string => {
  const prefixBudget = WEB_FUNCTION_NAME_LIMIT - nameSuffix.length;
  const prefix = stackName.slice(0, prefixBudget).replace(/-+$/g, '');
  return `${prefix}${nameSuffix}`;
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
