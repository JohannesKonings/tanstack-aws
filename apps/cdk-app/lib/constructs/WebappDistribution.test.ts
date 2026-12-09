import { App, Stack } from 'aws-cdk-lib';
import { MockIntegration, RestApi } from 'aws-cdk-lib/aws-apigateway';
import { Certificate } from 'aws-cdk-lib/aws-certificatemanager';
import {
  WebFunction,
  WebFunctionAuthType,
  WebFunctionCode,
  WebFunctionRuntime,
} from 'aws-cdk-lib/aws-lambda';
import { Bucket } from 'aws-cdk-lib/aws-s3';
import { describe, expect, it } from 'vite-plus/test';
import { WebappDistribution } from './WebappDistribution.ts';

const staticAssetPathPatterns = ['/assets/*'];

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const readPathPattern = (behavior: unknown): string | undefined => {
  if (!isRecord(behavior)) {
    return undefined;
  }

  const pathPattern = behavior.PathPattern;
  return typeof pathPattern === 'string' ? pathPattern : undefined;
};

const readDistributionWebAclIds = (template: unknown): unknown[] => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    return [];
  }

  const webAclIds: unknown[] = [];
  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource) || resource.Type !== 'AWS::CloudFront::Distribution') {
      continue;
    }
    if (!isRecord(resource.Properties) || !isRecord(resource.Properties.DistributionConfig)) {
      continue;
    }
    webAclIds.push(resource.Properties.DistributionConfig.WebACLId);
  }
  return webAclIds;
};

const readCacheBehaviorPathPatterns = (template: unknown): string[] => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    return [];
  }

  const patterns: string[] = [];
  for (const resource of Object.values(template.Resources)) {
    if (!isRecord(resource) || resource.Type !== 'AWS::CloudFront::Distribution') {
      continue;
    }
    if (!isRecord(resource.Properties) || !isRecord(resource.Properties.DistributionConfig)) {
      continue;
    }

    const { CacheBehaviors: cacheBehaviors } = resource.Properties.DistributionConfig;
    if (!Array.isArray(cacheBehaviors)) {
      continue;
    }

    for (const behavior of cacheBehaviors) {
      const pathPattern = readPathPattern(behavior);
      if (pathPattern) {
        patterns.push(pathPattern);
      }
    }
  }

  return patterns;
};

const synthesizeDistribution = (appStage: string, attachProtectedWebAcl?: boolean): unknown => {
  return synthesizeDistributionAssembly(
    appStage,
    'us-east-1',
    attachProtectedWebAcl,
  ).getStackByName('TestStack').template;
};

const synthesizeDistributionAssembly = (
  appStage: string,
  region: string,
  attachProtectedWebAcl?: boolean,
  customHostnames: string[] = [],
) => {
  const app = new App();
  const stack = new Stack(app, 'TestStack', {
    env: { account: '123456789012', region },
  });
  const assetsBucket = new Bucket(stack, 'AssetsBucket');
  const webappServerApi = new RestApi(stack, 'Api');
  webappServerApi.root.addMethod('GET', new MockIntegration());

  const hostnames = [undefined, ...customHostnames];
  for (const [index, customHostname] of hostnames.entries()) {
    const certificate =
      appStage === 'prod'
        ? Certificate.fromCertificateArn(
            stack,
            `ViewerCertificate${index.toString()}`,
            'arn:aws:acm:us-east-1:123456789012:certificate/11111111-2222-3333-4444-555555555555',
          )
        : undefined;

    new WebappDistribution(stack, `WebappDistribution${index.toString()}`, {
      appStage,
      assetsBucket,
      ...(attachProtectedWebAcl === undefined ? {} : { attachProtectedWebAcl }),
      ...(certificate ? { certificate } : {}),
      ...(customHostname === undefined ? {} : { customHostname }),
      description: `tanstack-aws Webapp (${appStage})`,
      server: { kind: 'api', api: webappServerApi },
    });
  }

  return app.synth();
};

const resourcesOfType = (template: unknown, type: string): Record<string, unknown>[] => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    return [];
  }

  const resources: Record<string, unknown>[] = [];
  for (const resource of Object.values(template.Resources)) {
    if (isRecord(resource) && resource.Type === type) {
      resources.push(resource);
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

describe('WebappDistribution static asset routing', () => {
  it('sends public favicon, font, manifest, and robots paths to the assets bucket', () => {
    const template = synthesizeDistribution('dev');

    expect(readCacheBehaviorPathPatterns(template)).toEqual(staticAssetPathPatterns);
    expect(readDistributionWebAclIds(template)).toEqual([undefined]);
  });

  it('sets a protected-stage WebACL from the deploy-time lookup', () => {
    const template = synthesizeDistribution('main');
    const webAclIds = readDistributionWebAclIds(template);

    expect(webAclIds).toEqual([
      {
        'Fn::GetAtt': [expect.stringContaining('ExistingDistributionWebAclLookup'), 'WebACLId'],
      },
    ]);
  });

  it('omits the protected-stage WebACL when attachment is disabled', () => {
    const template = synthesizeDistribution('prod', false);

    expect(readDistributionWebAclIds(template)).toEqual([undefined]);
  });
});

describe('CloudFront viewer certificate', () => {
  it('refuses a prod distribution that was not given a viewer certificate', () => {
    const app = new App();
    const stack = new Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-2' },
    });
    const assetsBucket = new Bucket(stack, 'AssetsBucket');
    const webappServerApi = new RestApi(stack, 'Api');
    webappServerApi.root.addMethod('GET', new MockIntegration());

    expect(
      () =>
        new WebappDistribution(stack, 'WebappDistribution', {
          appStage: 'prod',
          assetsBucket,
          description: 'tanstack-aws Webapp (prod)',
          server: { kind: 'api', api: webappServerApi },
        }),
    ).toThrow(/viewer certificate/);
  });

  it('leaves ephemeral stages on the CloudFront default certificate', () => {
    const assembly = synthesizeDistributionAssembly('feature-checkout', 'us-east-2', false, [
      'admin.tanstack-aws-examples.com',
    ]);

    expect(assembly.stacks).toHaveLength(1);
    const template = assembly.getStackByName('TestStack').template;
    expect(certificateKeyAlgorithms(template)).toEqual([]);
    expect(viewerCertificateArns(template)).toEqual([undefined, undefined]);
    expect(JSON.stringify(template)).not.toContain('CertificateRequestor');
  });
});

/**
 * Headers a CloudFront Function must not add or modify.
 * Disallowed and viewer-request read-only lists:
 * https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/edge-function-restrictions-all.html
 */
const cloudFrontFunctionRestrictedHeader = (name: string): boolean => {
  const header = name.toLowerCase();
  if (
    header.startsWith('x-amz-cf-') ||
    header.startsWith('x-amzn-') ||
    header.startsWith('x-edge-') ||
    header.startsWith('x-accel-')
  ) {
    return true;
  }

  return new Set([
    'connection',
    'content-length',
    'expect',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'proxy-connection',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'via',
    'x-cache',
    'x-forwarded-proto',
    'x-real-ip',
    'cloudfront-viewer-cert-pem',
    'client-cert',
    'client-cert-chain',
  ]).has(header);
};

const assignedHeaderNames = (functionCode: string): string[] => {
  return [...functionCode.matchAll(/headers\s*\[\s*['"]([^'"]+)['"]\s*\]\s*=/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
};

const cloudFrontFunctionCodes = (template: unknown): string[] => {
  return resourcesOfType(template, 'AWS::CloudFront::Function').flatMap((resource) => {
    if (!isRecord(resource.Properties)) {
      return [];
    }
    const { FunctionCode: functionCode } = resource.Properties;
    return typeof functionCode === 'string' ? [functionCode] : [];
  });
};

describe('viewer host CloudFront function', () => {
  it('stamps x-forwarded-host and never sets a restricted header', () => {
    const app = new App();
    const stack = new Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    const assetsBucket = new Bucket(stack, 'AssetsBucket');
    const webappServerApi = new RestApi(stack, 'Api');
    webappServerApi.root.addMethod('GET', new MockIntegration());

    new WebappDistribution(stack, 'WebappDistribution', {
      appStage: 'dev',
      assetsBucket,
      description: 'tanstack-aws admin (dev)',
      forwardViewerHost: true,
      server: { kind: 'api', api: webappServerApi },
    });

    const template = app.synth().getStackByName(stack.stackName).template;
    const functionCodes = cloudFrontFunctionCodes(template);
    expect(functionCodes).toHaveLength(1);

    const assigned = functionCodes.flatMap(assignedHeaderNames);
    expect(assigned.map((header) => header.toLowerCase())).toContain('x-forwarded-host');
    expect(assigned.filter(cloudFrontFunctionRestrictedHeader)).toEqual([]);
  });
});

describe('WebappDistribution web function origin', () => {
  it('signs the home-region endpoint with SigV4 always-amz-auth and lets CloudFront invoke it', () => {
    const app = new App();
    const stack = new Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    const assetsBucket = new Bucket(stack, 'AssetsBucket');
    const codeBucket = new Bucket(stack, 'CodeBucket', { versioned: true });
    const webappWebFunction = new WebFunction(stack, 'WebappServer', {
      code: WebFunctionCode.fromBucket(codeBucket, 'server.zip'),
      defaultEndpointAuth: WebFunctionAuthType.IAM_AUTH,
      runtime: WebFunctionRuntime.NODEJS_24_X,
    });

    new WebappDistribution(stack, 'WebappDistribution', {
      appStage: 'dev',
      assetsBucket,
      description: 'tanstack-aws Webapp (dev)',
      server: { kind: 'web', fn: webappWebFunction },
    });

    const template = app.synth().getStackByName(stack.stackName).template;
    const resources = isRecord(template) && isRecord(template.Resources) ? template.Resources : {};
    const originAccessControl = Object.values(resources).find((resource) => {
      return isRecord(resource) && resource.Type === 'AWS::CloudFront::OriginAccessControl';
    });

    expect(originAccessControl).toEqual(
      expect.objectContaining({
        Properties: expect.objectContaining({
          OriginAccessControlConfig: expect.objectContaining({
            OriginAccessControlOriginType: 'lambda',
            SigningBehavior: 'always-amz-auth',
            SigningProtocol: 'sigv4',
          }),
        }),
      }),
    );

    const resourcePolicy = Object.values(resources).find((resource) => {
      return isRecord(resource) && resource.Type === 'AWS::Lambda::ResourcePolicy';
    });
    const distributionLogicalId = Object.keys(resources).find((logicalId) => {
      const resource = resources[logicalId];
      return isRecord(resource) && resource.Type === 'AWS::CloudFront::Distribution';
    });
    expect(distributionLogicalId).toBeDefined();

    expect(resourcePolicy).toEqual(
      expect.objectContaining({
        Properties: expect.objectContaining({
          PolicyDocument: expect.objectContaining({
            Statement: expect.arrayContaining([
              expect.objectContaining({
                Action: 'lambda:InvokeWebFunctionEndpoint',
                Principal: { Service: 'cloudfront.amazonaws.com' },
                Condition: {
                  ArnLike: {
                    'AWS:SourceArn': {
                      'Fn::Join': [
                        '',
                        [
                          'arn:',
                          { Ref: 'AWS::Partition' },
                          ':cloudfront::123456789012:distribution/',
                          { Ref: distributionLogicalId },
                        ],
                      ],
                    },
                  },
                },
              }),
            ]),
          }),
        }),
      }),
    );
  });
});
