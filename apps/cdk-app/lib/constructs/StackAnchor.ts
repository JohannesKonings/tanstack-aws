import { CfnWaitConditionHandle } from 'aws-cdk-lib/aws-cloudformation';
import { Construct } from 'constructs';

/**
 * One resource so a stack that otherwise has nothing still has a Resources
 * section. CloudFormation rejects an empty one.
 */
export class StackAnchor extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new CfnWaitConditionHandle(this, 'Resource');
  }
}
