import { Aws, Validations } from 'aws-cdk-lib';
import {
  ManagedPolicy,
  Policy,
  PolicyStatement,
  Role,
  ServicePrincipal,
} from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import {
  DEVOPS_AGENT_MONITORING_ACCOUNT_ID_ENV,
  DEVOPS_AGENT_SPACE_ARN_ENV,
  devopsAgentSecondaryAccountConfig,
} from '../app-config.ts';
import { ENVS_SECRET_NAME } from './EnvsSecret.ts';

const ROLE_NAME = 'DevOpsAgentRole-SecondaryAccount';
const SERVICE_PRINCIPAL = 'aidevops.amazonaws.com';
const ACCESS_POLICY = 'AIDevOpsAgentAccessPolicy';
const CREATE_SERVICE_LINKED_ROLE_POLICY = 'AllowCreateServiceLinkedRoles';
const RESOURCE_EXPLORER_SERVICE_LINKED_ROLE =
  'role/aws-service-role/resource-explorer-2.amazonaws.com/AWSServiceRoleForResourceExplorer';

export type DevOpsAgentSecondaryAccountRoleProps = {
  /** Ops account id from `DEVOPS_AGENT_MONITORING_ACCOUNT_ID`. Checked at synth. Not written into the template. */
  readonly monitoringAccountId: string;
  /** Exact agent space ARN from `DEVOPS_AGENT_SPACE_ARN`. Checked at synth. Not written into the template. */
  readonly agentSpaceArn: string;
};

/**
 * Role the ops-account DevOps Agent space assumes in this source account.
 *
 * Trust conditions are Secrets Manager dynamic references to the `envs` secret
 * in this stack's region. Synth still requires both values, via these props,
 * so a missing or wildcard value fails before deploy. The resolved ids are
 * not CloudFormation template literals.
 */
export class DevOpsAgentSecondaryAccountRole extends Construct {
  public readonly role: Role;

  constructor(scope: Construct, id: string, props: DevOpsAgentSecondaryAccountRoleProps) {
    super(scope, id);

    devopsAgentSecondaryAccountConfig(props.monitoringAccountId, props.agentSpaceArn);

    this.role = new Role(this, 'Role', {
      roleName: ROLE_NAME,
      description: 'Role the ops-account DevOps Agent space assumes in this source account.',
      assumedBy: new ServicePrincipal(SERVICE_PRINCIPAL, {
        conditions: {
          StringEquals: {
            'aws:SourceAccount': envsSecretValue(DEVOPS_AGENT_MONITORING_ACCOUNT_ID_ENV),
          },
          ArnLike: {
            'aws:SourceArn': envsSecretValue(DEVOPS_AGENT_SPACE_ARN_ENV),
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
        'AWS DevOps Agent requires the AWS-managed AIDevOpsAgentAccessPolicy so investigation permissions stay current as AWS adds resource types.',
    });
  }
}

function envsSecretValue(jsonKey: string): string {
  // A plain string so CloudFormation resolves the dynamic reference in place.
  // Fn::Join does not resolve secretsmanager references nested inside it.
  return `{{resolve:secretsmanager:${ENVS_SECRET_NAME}:SecretString:${jsonKey}::}}`;
}
