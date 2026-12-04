import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { PRODUCTION_STAGE } from '../../../lib/stage-name.ts';
import { SharedWorkloadData } from './constructs/SharedWorkloadData.ts';
import { WorkloadFrontend } from './constructs/WorkloadFrontend.ts';
import type { CloudFrontViewerCertificates } from './global-services-stack.ts';
import {
  type WebappServerEnvironment,
  webappServerStackOutputs,
} from './webapp-server-environment.ts';

type TanstackAwsStackProps = cdk.StackProps & {
  appStage: string;
  /**
   * ECDSA P-384 certificates from GlobalServicesStack (us-east-1), declared in the app entry.
   * Required for prod, the only stage with public hostnames.
   */
  viewerCertificates?: CloudFrontViewerCertificates;
};

export class TanstackAwsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: TanstackAwsStackProps) {
    super(scope, id, props);

    if (props.appStage === PRODUCTION_STAGE && !props.viewerCertificates) {
      throw new Error(
        'Prod requires viewer certificates from GlobalServicesStack, declared in the app entry.',
      );
    }

    if (props.viewerCertificates) {
      // The certificates are marked ReferenceStrength.WEAK. This acknowledges
      // the app-wide default warning that would otherwise claim the reference is strong.
      cdk.Validations.of(this).acknowledge({
        id: 'Annotation::@aws-cdk/core:crossStackReferencesDefaultStrong',
        reason:
          'The CloudFront viewer certificates are referenced with ReferenceStrength.WEAK. There is no CloudFormation export to block certificate replacement.',
      });
    }

    const sharedData = new SharedWorkloadData(this, 'SharedWorkloadData', {
      appStage: props.appStage,
    });
    const environment: WebappServerEnvironment = {
      AURORA_CLUSTER_ARN: sharedData.auroraClusterArn,
      AURORA_SECRET_ARN: sharedData.auroraSecretArn,
      AURORA_DATABASE_NAME: sharedData.stageDatabaseName,
      AURORA_SCHEMA: sharedData.auroraSchema,
      DDB_TODOS_TABLE_NAME: sharedData.dbTodos.tableName,
      DDB_PERSONS_TABLE_NAME: sharedData.dbPersons.tableName,
      EVENTS_TABLE: sharedData.eventsTable.tableName,
    };

    new WorkloadFrontend(this, 'Webapp', {
      appLabel: 'Webapp',
      appStage: props.appStage,
      environment,
      sharedData,
      serverAssetPath: '.output/server',
      publicAssetPath: '.output/public',
      ...(props.viewerCertificates ? { certificate: props.viewerCertificates.webapp } : {}),
      webappFunctionType: 'event-function',
    });

    const admin = new WorkloadFrontend(this, 'WebappAdmin', {
      appLabel: 'Webapp admin',
      appStage: props.appStage,
      environment,
      sharedData,
      serverAssetPath: 'apps/webapp-admin/.output/server',
      publicAssetPath: 'apps/webapp-admin/.output/public',
      customHostname: 'admin.tanstack-aws-examples.com',
      ...(props.viewerCertificates ? { certificate: props.viewerCertificates.admin } : {}),
      // A pricing-plan WebACL can belong to only one distribution. The public
      // webapp owns it, so admin stays without a WebACL.
      attachProtectedWebAcl: false,
      serverGrants: 'aurora',
      webappFunctionType: 'web-function',
      webFunctionNameSuffix: '-webapp-admin',
    });

    const adminDistributionDomain = admin.distribution.distributionDomainName;
    new cdk.CfnOutput(this, 'WebappAdminDistributionDomain', {
      exportName: `${this.stackName}-WebappAdminDistributionDomain`,
      value: adminDistributionDomain,
    });
    new cdk.CfnOutput(this, 'WebappAdminDistributionUrl', {
      exportName: `${this.stackName}-WebappAdminDistributionUrl`,
      value: `https://${adminDistributionDomain}`,
    });

    const adminEndpoint = admin.webFunction?.endpoint.domainName;
    if (adminEndpoint) {
      new cdk.CfnOutput(this, 'WebappAdminWebFunctionEndpointDomain', {
        exportName: `${this.stackName}-WebappAdminWebFunctionEndpointDomain`,
        value: adminEndpoint,
      });
      new cdk.CfnOutput(this, 'WebappAdminWebFunctionEndpointUrl', {
        exportName: `${this.stackName}-WebappAdminWebFunctionEndpointUrl`,
        value: `https://${adminEndpoint}`,
      });
    }

    for (const output of webappServerStackOutputs(environment)) {
      new cdk.CfnOutput(this, output.logicalId, {
        exportName: `${this.stackName}-${output.logicalId}`,
        value: output.value,
      });
    }
  }
}
