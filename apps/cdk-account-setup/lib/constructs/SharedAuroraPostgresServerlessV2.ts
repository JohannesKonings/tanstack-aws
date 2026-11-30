import { Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import type { IKey } from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import { Construct } from 'constructs';

type SharedAuroraPostgresServerlessV2Props = {
  databaseName?: string;
  minCapacity?: number;
  maxCapacity?: number;
  encryptionKey: IKey;
  /**
   * Cluster snapshot already encrypted with `encryptionKey`.
   * CloudFormation creates this cluster from that snapshot.
   * Changing it replaces the cluster.
   */
  snapshotIdentifier: string;
};

const DEFAULT_DATABASE_NAME = 'tanstackaws';
// Aurora PostgreSQL 18.3+ accepts 0 ACU. 18.6 already does, so the engine stays put.
const DEFAULT_MIN_CAPACITY = 0;
const DEFAULT_MAX_CAPACITY = 4;
const AUTO_PAUSE_AFTER_IDLE = Duration.seconds(600);
const PREFERRED_MAINTENANCE_WINDOW = 'Sun:03:00-Sun:03:30';

/** Aurora PostgreSQL Serverless v2 cluster, Data API only. Cluster endpoints are unreachable; no direct TCP connections. */
export class SharedAuroraPostgresServerlessV2 extends Construct {
  public readonly vpc: ec2.Vpc;
  public readonly cluster: rds.DatabaseClusterBase;
  public readonly databaseName: string;

  constructor(scope: Construct, id: string, props: SharedAuroraPostgresServerlessV2Props) {
    super(scope, id);
    this.databaseName = props.databaseName ?? DEFAULT_DATABASE_NAME;

    this.vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2,
      natGateways: 0,
      restrictDefaultSecurityGroup: true,
      subnetConfiguration: [
        {
          name: 'Database',
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
        },
      ],
    });

    // Security group with NO ingress - Data API only; cluster endpoints are unreachable
    const clusterSecurityGroup = new ec2.SecurityGroup(this, 'ClusterSecurityGroup', {
      vpc: this.vpc,
      description: 'Aurora cluster - Data API only, no direct connections',
      allowAllOutbound: true,
    });

    const minCapacity = props.minCapacity ?? DEFAULT_MIN_CAPACITY;
    const maxCapacity = props.maxCapacity ?? DEFAULT_MAX_CAPACITY;

    this.cluster = new rds.DatabaseClusterFromSnapshot(this, 'Cluster', {
      engine: rds.DatabaseClusterEngine.auroraPostgres({
        version: rds.AuroraPostgresEngineVersion.VER_18_6,
      }),
      writer: rds.ClusterInstance.serverlessV2('Writer', {
        preferredMaintenanceWindow: PREFERRED_MAINTENANCE_WINDOW,
        autoMinorVersionUpgrade: false,
      }),
      preferredMaintenanceWindow: PREFERRED_MAINTENANCE_WINDOW,
      autoMinorVersionUpgrade: false,
      vpc: this.vpc,
      vpcSubnets: {
        subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
      },
      securityGroups: [clusterSecurityGroup],
      enableDataApi: true,
      serverlessV2MinCapacity: minCapacity,
      serverlessV2MaxCapacity: maxCapacity,
      // SecondsUntilAutoPause is valid only while the minimum is 0 ACU.
      serverlessV2AutoPauseDuration: minCapacity === 0 ? AUTO_PAUSE_AFTER_IDLE : undefined,
      // deletionProtection: true,
      deletionProtection: false,
      backup: {
        retention: Duration.days(7),
      },
      cloudwatchLogsExports: ['postgresql'],
      copyTagsToSnapshot: true,
      storageEncrypted: true,
      storageEncryptionKey: props.encryptionKey,
      snapshotIdentifier: props.snapshotIdentifier,
      snapshotCredentials: rds.SnapshotCredentials.fromGeneratedSecret('clusteradmin', {
        encryptionKey: props.encryptionKey,
      }),
    });

    this.cluster.applyRemovalPolicy(RemovalPolicy.SNAPSHOT);

    Validations.of(this.vpc).acknowledge({
      id: 'AwsSolutions-VPC7',
      reason: 'VPC Flow Logs add cost; account-setup stack for shared Aurora.',
    });
    Validations.of(this.cluster).acknowledge(
      {
        id: 'AwsSolutions-RDS10',
        reason: 'TEMPORARY',
      },
      {
        id: 'AwsSolutions-RDS11',
        reason: 'Port obfuscation adds operational complexity; Aurora in private subnets.',
      },
      {
        id: 'AwsSolutions-RDS6',
        reason:
          'This cluster is accessed via RDS Data API with Secrets Manager auth; IAM DB auth is not used.',
      },
      {
        id: 'AwsSolutions-RDS16',
        reason: 'Aurora PostgreSQL exports postgresql logs; RDS16 targets MySQL log types.',
      },
      {
        id: 'AwsSolutions-SMG4',
        reason:
          'Shared bootstrap secret rotation is handled out-of-band to avoid automatic credential churn.',
      },
    );
  }
}
