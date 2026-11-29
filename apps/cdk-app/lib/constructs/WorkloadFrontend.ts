import type { WebFunction } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
import type { WebappServerEnvironment } from '../webapp-server-environment.ts';
import type { SharedWorkloadData } from './SharedWorkloadData.ts';
import { WebappApi } from './WebappApi.ts';
import { WebappAssetsBucket } from './WebappAssetsBucket.ts';
import { WebappAssetsDeployment } from './WebappAssetsDeployment.ts';
import { WebappDistribution } from './WebappDistribution.ts';
import { WebappServer } from './WebappServer.ts';
import { WebappServerWebFunction } from './WebappServerWebFunction.ts';

type WorkloadFrontendProps = {
  appStage: string;
  /** Human-readable app name used in the CloudFront distribution description. */
  appLabel: string;
  environment: WebappServerEnvironment;
  sharedData: SharedWorkloadData;
  serverAssetPath: string;
  publicAssetPath: string;
  customHostname?: string;
  attachProtectedWebAcl?: boolean;
  /** API Gateway event function is the deployed default. Pass `web-function` for a web function origin. */
  webappFunctionType: 'event-function' | 'web-function';
};

export class WorkloadFrontend extends Construct {
  constructor(scope: Construct, id: string, props: WorkloadFrontendProps) {
    super(scope, id);

    let webappWebFunction: WebFunction | undefined;
    let webappApi: WebappApi | undefined;

    const {
      appStage,
      appLabel,
      environment,
      sharedData,
      serverAssetPath,
      publicAssetPath,
      customHostname,
      attachProtectedWebAcl,
      webappFunctionType,
    } = props;

    if (webappFunctionType === 'event-function') {
      const webappServer = new WebappServer(this, 'WebappServer', {
        environment,
        serverAssetPath,
      });
      sharedData.dbTodos.grantReadWriteData(webappServer.webappServer);
      sharedData.dbPersons.grantReadWriteData(webappServer.webappServer);
      sharedData.eventsTable.grantReadData(webappServer.webappServer);
      webappApi = new WebappApi(this, 'WebappApi', {
        webappServer: webappServer.webappServer,
      });
    } else if (webappFunctionType === 'web-function') {
      const webappServer = new WebappServerWebFunction(this, 'WebappServer', {
        environment,
        serverAssetPath,
      });
      sharedData.dbTodos.grantReadWriteData(webappServer.webappServer);
      sharedData.dbPersons.grantReadWriteData(webappServer.webappServer);
      sharedData.eventsTable.grantReadData(webappServer.webappServer);
      webappWebFunction = webappServer.webappServer;
    } else {
      throw new Error(`Invalid webapp function type: ${webappFunctionType}`);
    }

    const assetsBucket = new WebappAssetsBucket(this, 'WebappAssetsBucket');

    const distributionApiGw = new WebappDistribution(this, 'WebappDistributionApiGw', {
      appStage,
      assetsBucket: assetsBucket.assetsBucket,
      attachProtectedWebAcl,
      customHostname,
      description: `tanstack-aws ${appLabel} (${appStage})`,
      ...(webappApi ? { webappServerApi: webappApi.webappApi } : {}),
      ...(webappWebFunction ? { webappWebFunction } : {}),
    });

    new WebappAssetsDeployment(this, 'WebappAssetsDeploymentApiGw', {
      assetsBucket: assetsBucket.assetsBucket,
      distribution: distributionApiGw.distribution,
      publicAssetPath,
    });
  }
}
