import { Match, Template } from 'aws-cdk-lib/assertions';
import { AwsSolutionsChecks, ServerlessChecks } from 'cdk-nag';
import { describe, expect, it } from 'vite-plus/test';
import { snapshotSafeTemplate } from '../../../tooling/cdk-snapshot.ts';
import { createAccountSetupApp } from './cdk-app.ts';
import { GrokBotAlarmForwardingStack } from './grok-bot-alarm-forwarding-stack.ts';

const WEBHOOK_URL = 'https://example.com/grok-bot-alarms';

function alarmStack(webhookUrl = WEBHOOK_URL): GrokBotAlarmForwardingStack {
  return new GrokBotAlarmForwardingStack(createAccountSetupApp(), 'GrokBotAlarmForwardingStack', {
    env: {
      account: '123456789012',
      region: 'us-east-2',
    },
    grokBotAlarmWebhookUrl: webhookUrl,
  });
}

describe('GrokBotAlarmForwardingStack', () => {
  it('forwards CloudWatch ALARM events to the webhook with a bearer token reference', () => {
    const stack = alarmStack();
    const template = Template.fromStack(stack);

    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'GrokBotAlarmStateChange',
      EventPattern: {
        source: ['aws.cloudwatch'],
        'detail-type': ['CloudWatch Alarm State Change'],
        detail: {
          state: {
            value: ['ALARM'],
          },
        },
      },
      Targets: [
        Match.objectLike({
          Arn: Match.anyValue(),
          Input: Match.absent(),
          DeadLetterConfig: {
            Arn: Match.anyValue(),
          },
          RetryPolicy: {
            MaximumRetryAttempts: 185,
            MaximumEventAgeInSeconds: 86400,
          },
        }),
      ],
    });

    template.hasResourceProperties('AWS::Events::ApiDestination', {
      Name: 'GrokBotAlarmWebhook',
      HttpMethod: 'POST',
      InvocationEndpoint: WEBHOOK_URL,
      InvocationRateLimitPerSecond: 1,
    });

    template.hasResourceProperties('AWS::Events::Connection', {
      Name: 'GrokBotAlarmWebhook',
      AuthorizationType: 'API_KEY',
      AuthParameters: {
        ApiKeyAuthParameters: {
          ApiKeyName: 'Authorization',
          ApiKeyValue:
            'Bearer {{resolve:secretsmanager:envs:SecretString:GROK_BOT_ALARM_WEBHOOK_TOKEN::}}',
        },
      },
    });

    template.hasResourceProperties('AWS::SQS::Queue', {
      QueueName: 'GrokBotAlarmForwardingDlq',
      SqsManagedSseEnabled: true,
      MessageRetentionPeriod: 1209600,
    });

    const templateJson = template.toJSON();
    const resourcesJson = JSON.stringify(templateJson.Resources);
    expect(resourcesJson).toContain('aws:SecureTransport');
    expect(resourcesJson).not.toContain('GROK_BOT_ALARM_WEBHOOK_TOKEN_VALUE');
    expect(templateJson.Outputs).toHaveProperty('GrokBotAlarmRuleArn');
    expect(templateJson.Outputs).toHaveProperty('GrokBotAlarmDlqArn');
    expect(snapshotSafeTemplate(templateJson)).toMatchSnapshot();
  });

  it('rejects a webhook URL that is not https', () => {
    expect(() => alarmStack('http://example.com/hook')).toThrow(
      'GROK_BOT_ALARM_WEBHOOK_URL must be an https URL with no whitespace. Received "http://example.com/hook".',
    );
  });

  it('passes cdk-nag', () => {
    const stack = alarmStack();
    Template.fromStack(stack);
    expect(new AwsSolutionsChecks().validateScope(stack).violations).toEqual([]);
    expect(new ServerlessChecks().validateScope(stack).violations).toEqual([]);
  });
});
