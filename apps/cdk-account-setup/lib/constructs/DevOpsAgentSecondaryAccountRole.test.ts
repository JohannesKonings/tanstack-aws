import { Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { AwsSolutionsChecks, ServerlessChecks } from 'cdk-nag';
import { describe, expect, it } from 'vite-plus/test';
import { snapshotSafeTemplate } from '../../../../tooling/cdk-snapshot.ts';
import { DEVOPS_AGENT_SPACE_REGION } from '../app-config.ts';
import { createAccountSetupApp } from '../cdk-app.ts';
import { DevOpsAgentSecondaryAccountRole } from './DevOpsAgentSecondaryAccountRole.ts';

const MONITORING_ACCOUNT_ID = '111111111111';
const AGENT_SPACE_ID = '11111111-1111-4111-8111-111111111111';
const STACK_REGION = 'eu-west-1';
const MONITORING_ACCOUNT_REFERENCE =
  '{{resolve:secretsmanager:envs:SecretString:DEVOPS_AGENT_MONITORING_ACCOUNT_ID::}}';
const AGENT_SPACE_ID_REFERENCE =
  '{{resolve:secretsmanager:envs:SecretString:DEVOPS_AGENT_SPACE_ID::}}';
const RESOURCE_EXPLORER_ROLE_SUFFIX =
  ':role/aws-service-role/resource-explorer-2.amazonaws.com/AWSServiceRoleForResourceExplorer';

function setup(
  monitoringAccountId: string = MONITORING_ACCOUNT_ID,
  agentSpaceId: string = AGENT_SPACE_ID,
): { stack: Stack; role: DevOpsAgentSecondaryAccountRole } {
  const app = createAccountSetupApp();
  const stack = new Stack(app, 'Test', {
    env: { account: '123456789012', region: STACK_REGION },
  });
  const role = new DevOpsAgentSecondaryAccountRole(stack, 'DevOpsAgentSecondaryAccountRole', {
    monitoringAccountId,
    agentSpaceId,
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
                'aws:SourceArn': `arn:aws:aidevops:${DEVOPS_AGENT_SPACE_REGION}:${MONITORING_ACCOUNT_REFERENCE}:agentspace/${AGENT_SPACE_ID_REFERENCE}`,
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
    expect(resourcesJson).not.toContain(AGENT_SPACE_ID);
    expect(resourcesJson).not.toContain(STACK_REGION);
    expect(resourcesJson).not.toContain('agentspace/*');
    expect(resourcesJson).not.toContain('123456789012');
    expect(resourcesJson).toContain(`arn:aws:aidevops:${DEVOPS_AGENT_SPACE_REGION}:`);
    expect(resourcesJson).toContain(MONITORING_ACCOUNT_REFERENCE);
    expect(resourcesJson).toContain(AGENT_SPACE_ID_REFERENCE);
    expect(snapshotSafeTemplate(templateJson)).toMatchSnapshot();
  });

  it('rejects a wildcard agent space id', () => {
    expect(() => setup(MONITORING_ACCOUNT_ID, '*')).toThrow(
      "DEVOPS_AGENT_SPACE_ID must be a UUID, with no '*', ':', or '/'.",
    );
  });

  it('rejects an agent space id that contains a colon or a slash', () => {
    expect(() => setup(MONITORING_ACCOUNT_ID, `${AGENT_SPACE_ID}:extra`)).toThrow(
      "DEVOPS_AGENT_SPACE_ID must be a UUID, with no '*', ':', or '/'.",
    );
    expect(() => setup(MONITORING_ACCOUNT_ID, `${AGENT_SPACE_ID}/extra`)).toThrow(
      "DEVOPS_AGENT_SPACE_ID must be a UUID, with no '*', ':', or '/'.",
    );
  });

  it('rejects a monitoring account id that is not 12 digits', () => {
    expect(() => setup('11111111111', AGENT_SPACE_ID)).toThrow(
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
