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
  DEVOPS_AGENT_MONITORING_ACCOUNT_ID_ENV,
  DEVOPS_AGENT_SPACE_ID_ENV,
  DEVOPS_AGENT_SPACE_REGION,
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
  /** Agent space UUID from `DEVOPS_AGENT_SPACE_ID`. Checked at synth. Not written into the template. */
  readonly agentSpaceId: string;
};

/**
 * Role the ops-account DevOps Agent space assumes in this source account.
 *
 * Trust conditions are Secrets Manager dynamic references to the `envs` secret
 * in this stack's region. Synth still requires both values, via these props,
 * so a missing or non-UUID space id fails before deploy. The resolved ids are
 * not CloudFormation template literals. `aws:SourceArn` joins those references
 * into `arn:aws:aidevops:<DEVOPS_AGENT_SPACE_REGION>:<account>:agentspace/<id>`.
 */
export class DevOpsAgentSecondaryAccountRole extends Construct {
  public readonly role: Role;

  constructor(scope: Construct, id: string, props: DevOpsAgentSecondaryAccountRoleProps) {
    super(scope, id);

    devopsAgentSecondaryAccountConfig(props.monitoringAccountId, props.agentSpaceId);

    const monitoringAccountReference = envsSecretValue(DEVOPS_AGENT_MONITORING_ACCOUNT_ID_ENV);
    const agentSpaceIdReference = envsSecretValue(DEVOPS_AGENT_SPACE_ID_ENV);

    this.role = new Role(this, 'Role', {
      roleName: ROLE_NAME,
      description: 'Role the ops-account DevOps Agent space assumes in this source account.',
      assumedBy: new ServicePrincipal(SERVICE_PRINCIPAL, {
        conditions: {
          StringEquals: {
            'aws:SourceAccount': monitoringAccountReference,
          },
          ArnLike: {
            // Literal pieces. CDK renders this join as one string, so each
            // `{{resolve:secretsmanager:` reference stays contiguous inside the ARN.
            // The StackSet docs split "{{" from "resolve:secretsmanager:" to stop
            // CloudFormation resolving that pattern.
            'aws:SourceArn': Fn.join('', [
              `arn:aws:aidevops:${DEVOPS_AGENT_SPACE_REGION}:`,
              monitoringAccountReference,
              ':agentspace/',
              agentSpaceIdReference,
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
        'AWS DevOps Agent requires the AWS-managed AIDevOpsAgentAccessPolicy so investigation permissions stay current as AWS adds resource types.',
    });
  }
}

function envsSecretValue(jsonKey: string): string {
  return `{{resolve:secretsmanager:${ENVS_SECRET_NAME}:SecretString:${jsonKey}::}}`;
}
