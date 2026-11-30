import { Construct } from 'constructs';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';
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
  attachProtectedWebAcl?: boolean;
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
      attachProtectedWebAcl,
    } = props;

    const webappServer =
      props.webappFunctionType === 'web-function'
        ? {
            kind: 'web' as const,
            fn: new WebappServerWebFunction(this, 'WebappServer', {
              environment,
              serverAssetPath,
              webFunctionNameSuffix: props.webFunctionNameSuffix,
            }).webappServer,
          }
        : {
            kind: 'api' as const,
            fn: new WebappServer(this, 'WebappServer', {
              appStage,
              environment,
              serverAssetPath,
            }).webappServer,
          };

    sharedData.dbTodos.grantReadWriteData(webappServer.fn);
    sharedData.dbPersons.grantReadWriteData(webappServer.fn);
    sharedData.eventsTable.grantReadData(webappServer.fn);

    const assetsBucket = new WebappAssetsBucket(this, 'WebappAssetsBucket');

    // WebappDistributionApiGw and WebappAssetsDeploymentApiGw are historical construct IDs.
    // Renaming either one replaces the CloudFront distribution.
    const distributionApiGw = new WebappDistribution(this, 'WebappDistributionApiGw', {
      appStage,
      assetsBucket: assetsBucket.assetsBucket,
      attachProtectedWebAcl,
      customHostname,
      description: `tanstack-aws ${appLabel} (${appStage})`,
      server:
        webappServer.kind === 'web'
          ? webappServer
          : {
              kind: 'api',
              api: new WebappApi(this, 'WebappApi', { webappServer: webappServer.fn }).webappApi,
            },
    });

    new WebappAssetsDeployment(this, 'WebappAssetsDeploymentApiGw', {
      assetsBucket: assetsBucket.assetsBucket,
      distribution: distributionApiGw.distribution,
      publicAssetPath,
    });
  }
}
