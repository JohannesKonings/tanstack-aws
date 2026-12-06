import { Aws, Fn, Validations } from 'aws-cdk-lib';
import {
  ManagedPolicy,
  Policy,
  PolicyStatement,
  Role,
  ServicePrincipal,
} from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import {
  OPS_AGENT_MONITORING_ACCOUNT_ID_ENV,
  OPS_AGENT_SPACE_REGION,
  opsAgentMonitoringAccountId,
} from '../app-config.ts';
import { ENVS_SECRET_NAME } from './EnvsSecret.ts';

const ROLE_NAME = 'DevOpsAgentRole-SecondaryAccount';
const SERVICE_PRINCIPAL = 'aidevops.amazonaws.com';
const ACCESS_POLICY = 'AIDevOpsAgentAccessPolicy';
const CREATE_SERVICE_LINKED_ROLE_POLICY = 'AllowCreateServiceLinkedRoles';
const RESOURCE_EXPLORER_SERVICE_LINKED_ROLE =
  'role/aws-service-role/resource-explorer-2.amazonaws.com/AWSServiceRoleForResourceExplorer';

export type OpsAgentSecondaryAccountRoleProps = {
  /** Ops account id from `OPS_AGENT_MONITORING_ACCOUNT_ID`. Checked at synth. Not written into the template. */
  readonly monitoringAccountId: string;
};

/**
 * Role the ops account's Ops Agent spaces assume in this source account.
 *
 * `aws:SourceAccount` is the monitoring account id. `aws:SourceArn` is
 * `arn:aws:aidevops:<OPS_AGENT_SPACE_REGION>:<account>:agentspace/*`, so any
 * agent space in that account can assume the role. The account id is a
 * Secrets Manager dynamic reference, not a template literal.
 */
export class OpsAgentSecondaryAccountRole extends Construct {
  public readonly role: Role;

  constructor(scope: Construct, id: string, props: OpsAgentSecondaryAccountRoleProps) {
    super(scope, id);

    opsAgentMonitoringAccountId(props.monitoringAccountId);

    const monitoringAccountReference = envsSecretValue(OPS_AGENT_MONITORING_ACCOUNT_ID_ENV);

    this.role = new Role(this, 'Role', {
      roleName: ROLE_NAME,
      description: 'Role the ops account Ops Agent spaces assume in this source account.',
      assumedBy: new ServicePrincipal(SERVICE_PRINCIPAL, {
        conditions: {
          StringEquals: {
            'aws:SourceAccount': monitoringAccountReference,
          },
          ArnLike: {
            // Literal pieces. CDK renders this join as one string, so the
            // `{{resolve:secretsmanager:` reference stays contiguous inside the ARN.
            // The StackSet docs split "{{" from "resolve:secretsmanager:" to stop
            // CloudFormation resolving that pattern.
            'aws:SourceArn': Fn.join('', [
              `arn:aws:aidevops:${OPS_AGENT_SPACE_REGION}:`,
              monitoringAccountReference,
              ':agentspace/*',
            ]),
          },
        },
      }),
    });
    this.role.addManagedPolicy(ManagedPolicy.fromAwsManagedPolicyName(ACCESS_POLICY));

    new Policy(this, CREATE_SERVICE_LINKED_ROLE_POLICY, {
      policyName: CREATE_SERVICE_LINKED_ROLE_POLICY,
      roles: [this.role],
      statements: [
        new PolicyStatement({
          actions: ['iam:CreateServiceLinkedRole'],
          resources: [
            `arn:${Aws.PARTITION}:iam::${Aws.ACCOUNT_ID}:${RESOURCE_EXPLORER_SERVICE_LINKED_ROLE}`,
          ],
        }),
      ],
    });

    Validations.of(this.role).acknowledge({
      id: `AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/${ACCESS_POLICY}]`,
      reason:
        'AWS Ops Agent requires the AWS-managed AIDevOpsAgentAccessPolicy so investigation permissions stay current as AWS adds resource types.',
    });
  }
}

function envsSecretValue(jsonKey: string): string {
  return `{{resolve:secretsmanager:${ENVS_SECRET_NAME}:SecretString:${jsonKey}::}}`;
}
