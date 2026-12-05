import { CfnResource, Validations } from 'aws-cdk-lib';
import { Construct } from 'constructs';

const POLICY_NAME = 'account-log-retention';
const POLICY_DOCUMENT = '{"retentionInDays":30,"enforcementMode":"RETROACTIVE"}';

/** Account-level log retention for every log group in this stack's region. */
export class AccountLogRetentionPolicy extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    const policy = new CfnResource(this, 'Policy', {
      type: 'AWS::Logs::AccountPolicy',
      properties: {
        PolicyName: POLICY_NAME,
        PolicyDocument: POLICY_DOCUMENT,
        PolicyType: 'RETENTION_POLICY',
      },
    });

    Validations.of(policy).acknowledge({
      id: 'CloudFormation-Validate::W3030',
      reason:
        'CloudFormation documents PolicyType RETENTION_POLICY for AWS::Logs::AccountPolicy. The installed CloudFormation schema does not list that value yet.',
    });
  }
}
