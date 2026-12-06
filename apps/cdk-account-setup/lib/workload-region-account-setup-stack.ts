import * as cdk from 'aws-cdk-lib';
import type { IKey } from 'aws-cdk-lib/aws-kms';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { AccountLogRetentionPolicy } from './constructs/AccountLogRetentionPolicy.ts';
import { AgentSpaces } from './constructs/AgentSpaces.ts';
import { CloudWatchOmniSetup } from './constructs/CloudWatchOmniSetup.ts';
import { DevOpsAgentSecondaryAccountRole } from './constructs/DevOpsAgentSecondaryAccountRole.ts';
import { GrokBotAlarmForwarding } from './constructs/GrokBotAlarmForwarding.ts';
import { SharedAuroraPostgresServerlessV2 } from './constructs/SharedAuroraPostgresServerlessV2.ts';

export type WorkloadRegionAccountSetupStackProps = cdk.StackProps & {
  readonly securityAgent?: boolean;
  readonly devopsAgent?: boolean;
  readonly cloudWatchOmniAdminRoleArn: string;
  /** Account key from `AccountFoundationStack`. Aurora storage and credentials stay encrypted with this key. */
  readonly encryptionKey: IKey;
  /** Cluster snapshot copied onto `encryptionKey`. The cluster is created from this snapshot. */
  readonly auroraSnapshotIdentifier: string;
  /** Ops account that owns the DevOps Agent space. Checked at synth. The trust policy reads the same `envs` key at deploy. */
  readonly devopsAgentMonitoringAccountId: string;
  /** Exact agent space ARN. Checked at synth. The trust policy reads the same `envs` key at deploy. */
  readonly devopsAgentSpaceArn: string;
};

export class WorkloadRegionAccountSetupStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: WorkloadRegionAccountSetupStackProps) {
    super(scope, id, props);

    new AccountLogRetentionPolicy(this, 'AccountLogRetentionPolicy');

    new AgentSpaces(this, 'AgentSpaces', {
      securityAgent: props.securityAgent ?? true,
      devopsAgent: props.devopsAgent ?? true,
    });

    // IAM is global. This is the account-level stack in us-east-2, the region
    // of the `envs` secret. AccountSetupStack is in us-east-1, where that
    // secret cannot be resolved. The role is not part of the local agent space
    // and stays when `devopsAgent` is false.
    const devopsAgentSecondaryAccountRole = new DevOpsAgentSecondaryAccountRole(
      this,
      'DevOpsAgentSecondaryAccountRole',
      {
        monitoringAccountId: props.devopsAgentMonitoringAccountId,
        agentSpaceArn: props.devopsAgentSpaceArn,
      },
    );

    new cdk.CfnOutput(this, 'DevOpsAgentSecondaryAccountRoleArn', {
      value: devopsAgentSecondaryAccountRole.role.roleArn,
      description: 'Role the ops-account DevOps Agent space assumes in this source account.',
    });

    const sharedAurora = new SharedAuroraPostgresServerlessV2(
      this,
      'SharedAuroraPostgresServerlessV2',
      {
        encryptionKey: props.encryptionKey,
        snapshotIdentifier: props.auroraSnapshotIdentifier,
      },
    );
    const sharedAuroraSecret = sharedAurora.cluster.secret;

    if (!sharedAuroraSecret) {
      throw new Error('Shared Aurora cluster secret was not created.');
    }

    const parameterPrefix = '/tanstack-aws/shared/aurora';

    new ssm.StringParameter(this, 'SharedAuroraClusterArnParameter', {
      parameterName: `${parameterPrefix}/cluster-arn`,
      stringValue: sharedAurora.cluster.clusterArn,
    });
    new ssm.StringParameter(this, 'SharedAuroraSecretArnParameter', {
      parameterName: `${parameterPrefix}/secret-arn`,
      stringValue: sharedAuroraSecret.secretArn,
    });
    new ssm.StringParameter(this, 'SharedAuroraDatabaseNameParameter', {
      parameterName: `${parameterPrefix}/database-name`,
      stringValue: sharedAurora.databaseName,
    });

    new cdk.CfnOutput(this, 'SharedAuroraClusterArn', {
      value: sharedAurora.cluster.clusterArn,
      description: 'Shared Aurora PostgreSQL cluster ARN.',
    });
    new cdk.CfnOutput(this, 'SharedAuroraSecretArn', {
      value: sharedAuroraSecret.secretArn,
      description: 'Secrets Manager ARN for shared Aurora credentials.',
    });
    new cdk.CfnOutput(this, 'SharedAuroraDatabaseName', {
      value: sharedAurora.databaseName,
      description: 'Shared Aurora default database name.',
    });

    new CloudWatchOmniSetup(this, 'CloudWatchOmniSetup', {
      adminRoleArn: props.cloudWatchOmniAdminRoleArn,
    });

    // Construct id stays `Forwarding` so logical IDs match the former
    // GrokBotAlarmForwardingStack and a same-region stack refactor can move them.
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
