import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { GrokBotAlarmForwarding } from './constructs/GrokBotAlarmForwarding.ts';

/** EventBridge alarm forwarding in the workload region (us-east-2). */
export class GrokBotAlarmForwardingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const forwarding = new GrokBotAlarmForwarding(this, 'Forwarding');

    new cdk.CfnOutput(this, 'GrokBotAlarmRuleArn', {
      value: forwarding.rule.ruleArn,
      description: 'EventBridge rule that forwards CloudWatch ALARM events.',
    });
    new cdk.CfnOutput(this, 'GrokBotAlarmDlqArn', {
      value: forwarding.deadLetterQueue.queueArn,
      description: 'Dead-letter queue for failed Grok Bot alarm webhook posts.',
    });
  }
}
