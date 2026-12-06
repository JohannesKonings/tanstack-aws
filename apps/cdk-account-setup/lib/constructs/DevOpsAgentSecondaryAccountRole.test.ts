import { Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { AwsSolutionsChecks, ServerlessChecks } from 'cdk-nag';
import { describe, expect, it } from 'vite-plus/test';
import { snapshotSafeTemplate } from '../../../../tooling/cdk-snapshot.ts';
import { createAccountSetupApp } from '../cdk-app.ts';
import { DevOpsAgentSecondaryAccountRole } from './DevOpsAgentSecondaryAccountRole.ts';

const MONITORING_ACCOUNT_ID = '111111111111';
const AGENT_SPACE_ARN = 'arn:aws:aidevops:us-east-1:111111111111:agentspace/example-space';
const MONITORING_ACCOUNT_REFERENCE =
  '{{resolve:secretsmanager:envs:SecretString:DEVOPS_AGENT_MONITORING_ACCOUNT_ID::}}';
const AGENT_SPACE_REFERENCE =
  '{{resolve:secretsmanager:envs:SecretString:DEVOPS_AGENT_SPACE_ARN::}}';
const RESOURCE_EXPLORER_ROLE_SUFFIX =
  ':role/aws-service-role/resource-explorer-2.amazonaws.com/AWSServiceRoleForResourceExplorer';

function setup(
  monitoringAccountId: string = MONITORING_ACCOUNT_ID,
  agentSpaceArn: string = AGENT_SPACE_ARN,
): { stack: Stack; role: DevOpsAgentSecondaryAccountRole } {
  const app = createAccountSetupApp();
  const stack = new Stack(app, 'Test', {
    env: { account: '123456789012', region: 'us-east-2' },
  });
  const role = new DevOpsAgentSecondaryAccountRole(stack, 'DevOpsAgentSecondaryAccountRole', {
    monitoringAccountId,
    agentSpaceArn,
  });
  return { stack, role };
}

describe('DevOpsAgentSecondaryAccountRole', () => {
  it('trusts one ops-account agent space and can create the Resource Explorer service-linked role', () => {
    const { stack, role } = setup();
    const template = Template.fromStack(stack);

    expect(role.role.roleArn).toBeDefined();
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'DevOpsAgentRole-SecondaryAccount',
      Description: 'Role the ops-account DevOps Agent space assumes in this source account.',
      ManagedPolicyArns: [
        {
          'Fn::Join': [
            '',
            ['arn:', { Ref: 'AWS::Partition' }, ':iam::aws:policy/AIDevOpsAgentAccessPolicy'],
          ],
        },
      ],
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Action: 'sts:AssumeRole',
            Effect: 'Allow',
            Principal: { Service: 'aidevops.amazonaws.com' },
            Condition: {
              StringEquals: {
                'aws:SourceAccount': MONITORING_ACCOUNT_REFERENCE,
              },
              ArnLike: {
                'aws:SourceArn': AGENT_SPACE_REFERENCE,
              },
            },
          },
        ],
      },
    });

    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyName: 'AllowCreateServiceLinkedRoles',
      PolicyDocument: {
        Statement: [
          {
            Effect: 'Allow',
            Action: 'iam:CreateServiceLinkedRole',
            Resource: {
              'Fn::Join': [
                '',
                [
                  'arn:',
                  { Ref: 'AWS::Partition' },
                  ':iam::',
                  { Ref: 'AWS::AccountId' },
                  RESOURCE_EXPLORER_ROLE_SUFFIX,
                ],
              ],
            },
          },
        ],
      },
    });

    const templateJson = template.toJSON();
    const resourcesJson = JSON.stringify(templateJson.Resources);
    expect(resourcesJson).not.toContain(MONITORING_ACCOUNT_ID);
    expect(resourcesJson).not.toContain('example-space');
    expect(resourcesJson).not.toContain('agentspace/*');
    expect(resourcesJson).not.toContain('123456789012');
    expect(resourcesJson).toContain(MONITORING_ACCOUNT_REFERENCE);
    expect(resourcesJson).toContain(AGENT_SPACE_REFERENCE);
    expect(snapshotSafeTemplate(templateJson)).toMatchSnapshot();
  });

  it('rejects a wildcard agent space ARN', () => {
    expect(() =>
      setup(MONITORING_ACCOUNT_ID, 'arn:aws:aidevops:us-east-1:111111111111:agentspace/*'),
    ).toThrow(
      'DEVOPS_AGENT_SPACE_ARN must be one agent space ARN (arn:aws:aidevops:<region>:<account-id>:agentspace/<id>), not a wildcard.',
    );
  });

  it('rejects an agent space ARN from a different account', () => {
    expect(() =>
      setup('111111111111', 'arn:aws:aidevops:us-east-1:222222222222:agentspace/example-space'),
    ).toThrow(
      'DEVOPS_AGENT_SPACE_ARN must be an agent space in DEVOPS_AGENT_MONITORING_ACCOUNT_ID.',
    );
  });

  it('rejects a monitoring account id that is not 12 digits', () => {
    expect(() => setup('11111111111', AGENT_SPACE_ARN)).toThrow(
      'DEVOPS_AGENT_MONITORING_ACCOUNT_ID must be a 12-digit AWS account ID.',
    );
  });

  it('passes cdk-nag for the secondary account role', () => {
    const { stack } = setup();
    Template.fromStack(stack);

    expect(new AwsSolutionsChecks().validateScope(stack).violations).toEqual([]);
    expect(new ServerlessChecks().validateScope(stack).violations).toEqual([]);
  });
});
