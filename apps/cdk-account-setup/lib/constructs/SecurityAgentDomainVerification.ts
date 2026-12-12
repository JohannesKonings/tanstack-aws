import { CfnOutput, CustomResource, Duration, Fn, Stack, Validations } from 'aws-cdk-lib';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Code, Function, Runtime } from 'aws-cdk-lib/aws-lambda';
import { HostedZone, TxtRecord } from 'aws-cdk-lib/aws-route53';
import type { CfnTargetDomain } from 'aws-cdk-lib/aws-securityagent';
import {
  AwsCustomResource,
  AwsCustomResourcePolicy,
  PhysicalResourceId,
  Provider,
} from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

/** Apex whose TXT proof covers subdomains such as admin.tanstack-aws-examples.com. */
export const SECURITY_AGENT_APEX_DOMAIN = 'tanstack-aws-examples.com';
/**
 * Console TXT values use this prefix. The API describes `Token` as the value to
 * publish and does not say whether the prefix is already included.
 */
export const SECURITY_AGENT_DNS_TXT_PREFIX = 'aws-securityagent-domain-verification=';
/** Calls after the TXT record exists. Later calls wait so a resolver can see the record. */
const VERIFICATION_ATTEMPTS = 3;
const VERIFICATION_PAUSE_SECONDS = 20;

type SecurityAgentDomainVerificationProps = {
  readonly targetDomain: CfnTargetDomain;
};

/**
 * Writes the DNS TXT proof for the apex target domain and calls `verifyTargetDomain`.
 * The API has no waiter. A short pause and a repeat call cover the usual Route 53 delay.
 * A response of `PENDING` still succeeds the custom resource; the last status is a stack output.
 */
export class SecurityAgentDomainVerification extends Construct {
  readonly recordName: string;
  readonly token: string;

  constructor(scope: Construct, id: string, props: SecurityAgentDomainVerificationProps) {
    super(scope, id);

    const hostedZone = HostedZone.fromLookup(this, 'HostedZone', {
      domainName: SECURITY_AGENT_APEX_DOMAIN,
    });
    // The resource schema lists VerificationDetails, not VerificationDetails.DnsTxt.Token.
    // Nested GetAtt fails schema validation, so the token is read with BatchGetTargetDomains.
    const verificationDetails = new AwsCustomResource(this, 'ReadVerificationDetails', {
      installLatestAwsSdk: true,
      memorySize: 512,
      timeout: Duration.minutes(5),
      onCreate: readVerificationDetailsCall(props.targetDomain),
      onUpdate: readVerificationDetailsCall(props.targetDomain),
      policy: AwsCustomResourcePolicy.fromStatements([
        new PolicyStatement({
          sid: 'ReadTargetDomainVerification',
          actions: ['securityagent:BatchGetTargetDomains'],
          resources: ['*'],
        }),
      ]),
    });
    verificationDetails.node.addDependency(props.targetDomain);
    const dnsRecordName = verificationDetails.getResponseField(
      'targetDomains.0.verificationDetails.dnsTxt.dnsRecordName',
    );
    this.recordName = Fn.select(0, Fn.split(`.${SECURITY_AGENT_APEX_DOMAIN}`, dnsRecordName));
    this.token = verificationDetails.getResponseField(
      'targetDomains.0.verificationDetails.dnsTxt.token',
    );
    const txtRecord = new TxtRecord(this, 'OwnershipTxtRecord', {
      zone: hostedZone,
      recordName: this.recordName,
      values: [this.token, Fn.join('', [SECURITY_AGENT_DNS_TXT_PREFIX, this.token])],
      ttl: Duration.minutes(1),
      comment:
        'Security Agent domain ownership. One value is Token as returned. The other adds aws-securityagent-domain-verification= so either API shape matches.',
    });
    txtRecord.node.addDependency(props.targetDomain);

    const pauseProvider = verificationPauseProvider(this);
    let previous: Construct = txtRecord;
    let lastVerification: AwsCustomResource | undefined;
    for (let attempt = 1; attempt <= VERIFICATION_ATTEMPTS; attempt += 1) {
      if (attempt > 1) {
        const wait = new CustomResource(this, `Pause${attempt.toString()}`, {
          serviceToken: pauseProvider.serviceToken,
          properties: {
            attempt: attempt.toString(),
            seconds: VERIFICATION_PAUSE_SECONDS.toString(),
          },
        });
        wait.node.addDependency(previous);
        previous = wait;
      }
      const verify = new AwsCustomResource(this, `VerifyTargetDomain${attempt.toString()}`, {
        installLatestAwsSdk: true,
        memorySize: 512,
        timeout: Duration.minutes(5),
        onCreate: verifyTargetDomainCall(props.targetDomain, attempt),
        onUpdate: verifyTargetDomainCall(props.targetDomain, attempt),
        policy: AwsCustomResourcePolicy.fromStatements([
          new PolicyStatement({
            sid: 'VerifyTargetDomain',
            actions: ['securityagent:VerifyTargetDomain'],
            resources: ['*'],
          }),
        ]),
      });
      verify.node.addDependency(previous);
      previous = verify;
      lastVerification = verify;
    }
    if (!lastVerification) {
      throw new Error('Security Agent domain verification was not created.');
    }

    const stack = Stack.of(this);
    new CfnOutput(stack, 'SecurityAgentDnsTxtRecordName', {
      value: this.recordName,
      description:
        'TXT name from BatchGetTargetDomains verificationDetails.dnsTxt.dnsRecordName, relative to the apex zone. Confirm on the first deploy.',
    });
    new CfnOutput(stack, 'SecurityAgentDnsTxtToken', {
      value: this.token,
      description:
        'verificationDetails.dnsTxt.token as returned. Confirm whether it already includes aws-securityagent-domain-verification=.',
    });
    new CfnOutput(stack, 'SecurityAgentTargetDomainVerificationStatus', {
      value: lastVerification.getResponseField('status'),
      description:
        'Status from the last verifyTargetDomain call. PENDING means DNS was not visible yet; update the stack to call verify again.',
    });
    acknowledgeVerification(this);
  }
}

function acknowledgeVerification(scope: Construct): void {
  const findings = [
    {
      id: 'AwsSolutions-IAM5[Resource::*]',
      reason:
        'securityagent:VerifyTargetDomain and securityagent:BatchGetTargetDomains do not support resource ARNs. The custom resource policy allows only those two actions.',
    },
    {
      id: 'AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole]',
      reason:
        'The verification pause and the AWS SDK custom-resource provider only write their own CloudWatch logs. AWSLambdaBasicExecutionRole is the execution policy for that, and the account log retention policy covers the groups.',
    },
    {
      id: 'AwsSolutions-IAM5[Resource::<AgentSpacesDomainVerificationVerificationPause02D4FE2C.Arn>:*]',
      reason:
        'The custom-resource framework invokes the pause function. CDK grants that invoke on the function ARN with a trailing wildcard.',
    },
    {
      id: 'AwsSolutions-L1',
      reason:
        'The pause function uses the current Node.js 26 runtime. The AWS SDK provider and the custom-resource framework use the runtime shipped with aws-cdk-lib, which this package does not override.',
    },
    {
      id: 'Serverless-LambdaDefaultMemorySize',
      reason:
        'The pause is a 20 second sleep. The provider framework memory is the CDK default. Neither function is on a request path.',
    },
    {
      id: 'Serverless-LambdaDLQ',
      reason:
        'CloudFormation retries a failed custom resource. A separate dead-letter queue would hide the stack error that a failed verification must surface.',
    },
    {
      id: 'Serverless-LambdaTracing',
      reason:
        'These functions run only during stack create and update. X-Ray traces would not change the verification result.',
    },
    {
      id: 'Serverless-LambdaLatestVersion',
      reason:
        'The provider functions are owned by aws-cdk-lib. Publishing a numeric Lambda version would replace them on every CDK upgrade.',
    },
  ] as const;
  Validations.of(scope).acknowledge(...findings);
  // The SDK provider Lambda is a stack-level singleton, not a child of this construct.
  const provider = Stack.of(scope).node.tryFindChild('AWS679f53fac002430cb0da5b7982bd2287');
  if (!provider) {
    throw new Error(
      'Security Agent verification could not find the AWS SDK custom-resource provider.',
    );
  }
  Validations.of(provider).acknowledge(...findings);
}

function readVerificationDetailsCall(targetDomain: CfnTargetDomain) {
  return {
    service: 'SecurityAgent',
    action: 'batchGetTargetDomains',
    parameters: {
      targetDomainIds: [targetDomain.attrTargetDomainId],
    },
    physicalResourceId: PhysicalResourceId.of(
      Fn.join(':', ['target-domain-verification', targetDomain.attrTargetDomainId]),
    ),
  };
}

function verifyTargetDomainCall(targetDomain: CfnTargetDomain, attempt: number) {
  return {
    service: 'SecurityAgent',
    action: 'verifyTargetDomain',
    parameters: {
      targetDomainId: targetDomain.attrTargetDomainId,
    },
    physicalResourceId: PhysicalResourceId.of(
      Fn.join(':', ['verify-target-domain', targetDomain.attrTargetDomainId, attempt.toString()]),
    ),
    outputPaths: ['status', 'targetDomainId', 'verificationStatusReason'],
  };
}

function verificationPauseProvider(scope: Construct): Provider {
  const pauseFunction = new Function(scope, 'VerificationPause', {
    runtime: Runtime.NODEJS_26_X,
    handler: 'index.handler',
    memorySize: 256,
    timeout: Duration.seconds(60),
    description: 'Waits before the next Security Agent verifyTargetDomain call.',
    code: Code.fromInline(`
      exports.handler = async function (event) {
        if (event.RequestType === 'Delete') {
          return;
        }
        const seconds = Number(event.ResourceProperties.seconds);
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        return {
          PhysicalResourceId: 'security-agent-verification-pause-' + event.ResourceProperties.attempt,
        };
      };
    `),
  });
  Validations.of(pauseFunction).acknowledge({
    id: 'AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole]',
    reason:
      'The pause function only writes its own CloudWatch logs. AWSLambdaBasicExecutionRole is the Lambda execution policy for that, and the account log retention policy covers the group.',
  });
  return new Provider(scope, 'VerificationPauseProvider', {
    onEventHandler: pauseFunction,
  });
}
