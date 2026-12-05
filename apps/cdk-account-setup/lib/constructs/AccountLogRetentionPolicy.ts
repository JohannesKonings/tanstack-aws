import { CfnResource, Validations } from 'aws-cdk-lib';
import { Construct } from 'constructs';

// Plain CfnResource until CDK supports RETENTION_POLICY.
// Check on each aws-cdk-lib release. When the bundled schema includes
// RETENTION_POLICY and W3030 is gone, move to CfnAccountPolicy.
// If a dedicated L2 or Mixin appears, use that.

/** Account-level log retention for every log group in this stack's region. */
export class AccountLogRetentionPolicy extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    Validations.of(
      new CfnResource(this, 'Policy', {
        type: 'AWS::Logs::AccountPolicy',
        properties: {
          PolicyName: 'account-log-retention',
          PolicyDocument: '{"retentionInDays":30,"enforcementMode":"RETROACTIVE"}',
          PolicyType: 'RETENTION_POLICY',
        },
      }),
    ).acknowledge({
      id: 'CloudFormation-Validate::W3030',
      reason:
        'CloudFormation documents PolicyType RETENTION_POLICY for AWS::Logs::AccountPolicy. The installed CloudFormation schema does not list that value yet.',
    });
  }
}
