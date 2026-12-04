import { App, Stack } from 'aws-cdk-lib';
import { MockIntegration, RestApi } from 'aws-cdk-lib/aws-apigateway';
import { Bucket } from 'aws-cdk-lib/aws-s3';
import { describe, expect, it } from 'vite-plus/test';
import { GLOBAL_SERVICES_REGION } from '../../../lib/workload-region.ts';
import { WebappDistribution } from './constructs/WebappDistribution.ts';
import { GlobalServicesStack } from './global-services-stack.ts';
import { TanstackAwsStack } from './tanstack-aws.ts';

const GLOBAL_SERVICES_STACK_NAME = 'TestStack-GlobalServices';

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const resourcesOfType = (template: unknown, type: string): Record<string, unknown>[] => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    return [];
  }

  const resources: Record<string, unknown>[] = [];
  for (const [logicalId, resource] of Object.entries(template.Resources)) {
    if (isRecord(resource) && resource.Type === type) {
      resources.push({ ...resource, logicalId });
    }
  }
  return resources;
};

const certificateKeyAlgorithms = (template: unknown): unknown[] => {
  return resourcesOfType(template, 'AWS::CertificateManager::Certificate').map((resource) => {
    return isRecord(resource.Properties) ? resource.Properties.KeyAlgorithm : undefined;
  });
};

const viewerCertificateArns = (template: unknown): unknown[] => {
  return resourcesOfType(template, 'AWS::CloudFront::Distribution').map((resource) => {
    if (!isRecord(resource.Properties) || !isRecord(resource.Properties.DistributionConfig)) {
      return undefined;
    }
    const viewerCertificate = resource.Properties.DistributionConfig.ViewerCertificate;
    return isRecord(viewerCertificate) ? viewerCertificate.AcmCertificateArn : undefined;
  });
};

describe('GlobalServicesStack', () => {
  it('requests ECDSA P-384 certificates in us-east-1 and the workload reads them with a weak reference', () => {
    const app = new App();
    const globalServices = new GlobalServicesStack(app, GLOBAL_SERVICES_STACK_NAME, {
      adminDomainName: 'admin.tanstack-aws-examples.com',
      env: { account: '123456789012', region: GLOBAL_SERVICES_REGION },
      webappDomainName: 'tanstack-aws-examples.com',
    });
    const workload = new Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-2' },
    });
    const assetsBucket = new Bucket(workload, 'AssetsBucket');
    const webappServerApi = new RestApi(workload, 'Api');
    webappServerApi.root.addMethod('GET', new MockIntegration());

    const certificatesByDistribution = [
      { certificate: globalServices.certificates.webapp },
      {
        certificate: globalServices.certificates.admin,
        customHostname: 'admin.tanstack-aws-examples.com',
      },
    ];
    for (const [index, distribution] of certificatesByDistribution.entries()) {
      new WebappDistribution(workload, `WebappDistribution${index.toString()}`, {
        appStage: 'prod',
        assetsBucket,
        attachProtectedWebAcl: false,
        certificate: distribution.certificate,
        ...('customHostname' in distribution
          ? { customHostname: distribution.customHostname }
          : {}),
        description: 'tanstack-aws Webapp (prod)',
        server: { kind: 'api', api: webappServerApi },
      });
    }
    workload.addStackDependency(globalServices);

    const assembly = app.synth();
    const globalServicesTemplate = assembly.getStackByName(GLOBAL_SERVICES_STACK_NAME)
      .template as unknown;
    const workloadTemplate = assembly.getStackByName('TestStack').template;
    const certificateResources = resourcesOfType(
      globalServicesTemplate,
      'AWS::CertificateManager::Certificate',
    );

    expect(certificateResources.map((resource) => resource.logicalId)).toEqual([
      expect.stringContaining('P384TanstackAwsExamplesCom'),
      expect.stringContaining('P384AdminTanstackAwsExamplesCom'),
    ]);
    expect(certificateKeyAlgorithms(globalServicesTemplate)).toEqual([
      'EC_secp384r1',
      'EC_secp384r1',
    ]);
    expect(certificateResources).toEqual([
      expect.objectContaining({
        Properties: expect.objectContaining({
          DomainName: 'tanstack-aws-examples.com',
          KeyAlgorithm: 'EC_secp384r1',
          ValidationMethod: 'DNS',
        }),
      }),
      expect.objectContaining({
        Properties: expect.objectContaining({
          DomainName: 'admin.tanstack-aws-examples.com',
          KeyAlgorithm: 'EC_secp384r1',
          ValidationMethod: 'DNS',
        }),
      }),
    ]);
    expect(certificateKeyAlgorithms(workloadTemplate)).toEqual([]);
    expect(JSON.stringify(globalServicesTemplate)).not.toContain('CertificateRequestor');

    const outputs =
      isRecord(globalServicesTemplate) && isRecord(globalServicesTemplate.Outputs)
        ? globalServicesTemplate.Outputs
        : {};
    expect(Object.keys(outputs).length).toBeGreaterThan(0);
    for (const output of Object.values(outputs)) {
      expect(isRecord(output) ? output.Export : undefined).toBeUndefined();
    }

    const crossStackTemplates = `${JSON.stringify(globalServicesTemplate)}${JSON.stringify(workloadTemplate)}`;
    expect(crossStackTemplates).not.toContain('Fn::ImportValue');
    expect(crossStackTemplates).not.toContain('CrossRegionExport');
    expect(crossStackTemplates).not.toContain('Custom::CrossRegionExportReader');
    expect(crossStackTemplates).not.toContain('Custom::CrossRegionExportWriter');

    expect(viewerCertificateArns(workloadTemplate)).toEqual([
      {
        'Fn::GetStackOutput': expect.objectContaining({
          Region: 'us-east-1',
          StackName: GLOBAL_SERVICES_STACK_NAME,
        }),
      },
      {
        'Fn::GetStackOutput': expect.objectContaining({
          Region: 'us-east-1',
          StackName: GLOBAL_SERVICES_STACK_NAME,
        }),
      },
    ]);
    expect(workload.dependencies.map((dependency) => dependency.stackName)).toContain(
      GLOBAL_SERVICES_STACK_NAME,
    );
  }, 60_000);

  it('refuses to synthesize prod without the certificates passed from the app entry', () => {
    const app = new App();
    expect(
      () =>
        new TanstackAwsStack(app, 'TanstackAwsStack-prod', {
          appStage: 'prod',
          env: { account: '123456789012', region: 'us-east-2' },
        }),
    ).toThrow(/GlobalServicesStack/);
  });
});
