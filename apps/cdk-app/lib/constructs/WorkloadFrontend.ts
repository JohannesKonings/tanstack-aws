import type { ICertificate } from 'aws-cdk-lib/aws-certificatemanager';
import type { Distribution } from 'aws-cdk-lib/aws-cloudfront';
import type { WebFunction } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';
import type { WebappServerGrants } from './add-webapp-server-permissions.ts';
import type { SharedWorkloadData } from './SharedWorkloadData.ts';
import { WebappApi } from './WebappApi.ts';
import { WebappAssetsBucket } from './WebappAssetsBucket.ts';
import { WebappAssetsDeployment } from './WebappAssetsDeployment.ts';
import { WebappDistribution } from './WebappDistribution.ts';
import { WebappServer } from './WebappServer.ts';
import { WebappServerWebFunction } from './WebappServerWebFunction.ts';

type WorkloadFrontendBaseProps = {
  appStage: string;
  /** Human-readable app name used in the CloudFront distribution description. */
  appLabel: string;
  environment: WebappServerEnvironment;
  sharedData: SharedWorkloadData;
  serverAssetPath: string;
  publicAssetPath: string;
  customHostname?: string;
  /** Viewer certificate from the us-east-1 stack. Prod distributions require it. */
  certificate?: ICertificate;
  attachProtectedWebAcl?: boolean;
  /**
   * `workload` grants Aurora, DynamoDB, Bedrock, and CloudWatch.
   * `aurora` grants the Data API, the database secret, and the account key.
   */
  serverGrants?: WebappServerGrants;
  /** Merged into the server Lambda environment. Admin uses this for auth settings. */
  additionalEnvironment?: Record<string, string>;
  /**
   * Viewer-request function that copies the public host into `x-forwarded-host`.
   * Admin auth builds its callback URL from that host on stages without a fixed hostname.
   */
  forwardViewerHost?: boolean;
};

type WorkloadFrontendProps = WorkloadFrontendBaseProps &
  (
    | {
        /** API Gateway event function is the deployed default. */
        webappFunctionType: 'event-function';
      }
    | {
        /** Web function origin. The suffix keeps a second function off the admin physical name. */
        webappFunctionType: 'web-function';
        webFunctionNameSuffix: string;
      }
  );

export class WorkloadFrontend extends Construct {
  readonly distribution: Distribution;
  readonly webFunction?: WebFunction;

  constructor(scope: Construct, id: string, props: WorkloadFrontendProps) {
    super(scope, id);

    const {
      appStage,
      appLabel,
      environment,
      sharedData,
      serverAssetPath,
      publicAssetPath,
      customHostname,
      certificate,
      additionalEnvironment,
      attachProtectedWebAcl,
      forwardViewerHost,
      serverGrants = 'workload',
    } = props;

    const webappServer =
      props.webappFunctionType === 'web-function'
        ? {
            kind: 'web' as const,
            fn: new WebappServerWebFunction(this, 'WebappServer', {
              additionalEnvironment,
              appStage,
              environment,
              serverAssetPath,
              serverGrants,
              webFunctionNameSuffix: props.webFunctionNameSuffix,
            }).webappServer,
          }
        : {
            kind: 'api' as const,
            fn: new WebappServer(this, 'WebappServer', {
              appStage,
              environment,
              serverAssetPath,
              serverGrants,
            }).webappServer,
          };

    this.webFunction = webappServer.kind === 'web' ? webappServer.fn : undefined;

    if (serverGrants === 'workload') {
      sharedData.dbTodos.grantReadWriteData(webappServer.fn);
      sharedData.dbPersons.grantReadWriteData(webappServer.fn);
      sharedData.eventsTable.grantReadData(webappServer.fn);
    }

    const assetsBucket = new WebappAssetsBucket(this, 'WebappAssetsBucket');

    // WebappDistributionApiGw and WebappAssetsDeploymentApiGw are historical construct IDs.
    // Renaming either one replaces the CloudFront distribution.
    const distributionApiGw = new WebappDistribution(this, 'WebappDistributionApiGw', {
      appStage,
      assetsBucket: assetsBucket.assetsBucket,
      attachProtectedWebAcl,
      certificate,
      customHostname,
      description: `tanstack-aws ${appLabel} (${appStage})`,
      forwardViewerHost,
      server:
        webappServer.kind === 'web'
          ? webappServer
          : {
              kind: 'api',
              api: new WebappApi(this, 'WebappApi', { webappServer: webappServer.fn }).webappApi,
            },
    });

    this.distribution = distributionApiGw.distribution;

    new WebappAssetsDeployment(this, 'WebappAssetsDeploymentApiGw', {
      assetsBucket: assetsBucket.assetsBucket,
      distribution: distributionApiGw.distribution,
      publicAssetPath,
    });
  }
}
