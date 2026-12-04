import { Duration, RemovalPolicy, Resource, Validations } from 'aws-cdk-lib';
// oxlint-disable max-statements
import type { RestApi } from 'aws-cdk-lib/aws-apigateway';
import { DnsValidatedCertificate, type ICertificate } from 'aws-cdk-lib/aws-certificatemanager';
import {
  AllowedMethods,
  CachePolicy,
  CfnDistribution,
  Distribution,
  FunctionUrlOriginAccessControl,
  HttpVersion,
  type IOrigin,
  OriginRequestPolicy,
  ResponseHeadersPolicy,
  Signing,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, RestApiOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import type { WebFunction } from 'aws-cdk-lib/aws-lambda';
import { ARecord, HostedZone, RecordTarget } from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import type { Bucket } from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { PRODUCTION_STAGE, usesCloudFrontFreePlan } from '../../../../lib/stage-name.ts';
import { ADMIN_REQUEST_TIMEOUT_SECONDS } from '../admin-request-timeout.ts';
import { preserveProtectedStageWebAcl } from './ProtectedStageWebAcl.ts';

// const cspAllowedSources = [
//   'https://login.microsoftonline.com',
//   'https://graph.microsoft.com', // to fetch user profile photo
// ];

// const domainName = '*.cloudfront.net';

// main/prod distributions use CloudFront's Free pricing plan, which allows at most
// five additional cache behaviors (excluding the default SSR behavior).
const CLOUDFRONT_FREE_PLAN_MAX_CACHE_BEHAVIORS = 5;

export type WebappDistributionServer =
  | { kind: 'api'; api: RestApi }
  | { kind: 'web'; fn: WebFunction };

type DistributionProps = {
  appStage: string;
  /** Human-readable label shown as the CloudFront distribution description in the AWS console. */
  description: string;
  server: WebappDistributionServer;
  assetsBucket: Bucket;
  customHostname?: string;
  /** Viewer certificate from the us-east-1 stack. Required when `appStage` is prod. */
  certificate?: ICertificate;
  /**
   * Protected stages (`main`, `prod`) copy the console-managed WebACL onto the
   * distribution. A pricing-plan WebACL can belong to only one distribution.
   * The public webapp keeps it; additional frontends pass `false` permanently.
   */
  attachProtectedWebAcl?: boolean;
};
export class WebappDistribution extends Construct {
  public readonly distribution: Distribution;

  constructor(scope: Construct, id: string, props: DistributionProps) {
    super(scope, id);

    const {
      appStage,
      description,
      server,
      assetsBucket,

      customHostname,
      certificate,
      attachProtectedWebAcl = true,
    } = props;

    const baseDomain = 'tanstack-aws-examples.com';
    const isProd = appStage === PRODUCTION_STAGE;
    const hasCloudFrontFreePlane = usesCloudFrontFreePlan(appStage);
    const distributionDomainName = customHostname ?? baseDomain;

    // Prod is the only stage with a public hostname. The certificate is created
    // in the us-east-1 stack and passed in. Other stages, including ephemeral
    // branch stages, keep the CloudFront default certificate.
    let domainConfig: { domainNames: string[]; certificate: ICertificate } | undefined;
    if (isProd) {
      if (!certificate) {
        throw new Error(
          `Prod distribution ${distributionDomainName} requires a viewer certificate from the us-east-1 stack.`,
        );
      }
      domainConfig = {
        domainNames: [distributionDomainName],
        certificate,
      };

      // TODO(cleanup): remove after the prod deploy that points CloudFront at the
      // P-384 certificates. One-time migration exception: this legacy construct
      // stays at its historical path so CloudFormation does not replace it.
      // DeletionPolicy Retain on the requestor custom resource keeps the next
      // removal from running the Lambda, which would delete the shared ACM DNS
      // validation CNAMEs. The follow-up then deletes the old RSA-2048
      // certificates in ACM us-east-1 by hand.
      const legacyHostedZone = HostedZone.fromLookup(this, 'HostedZone', {
        domainName: baseDomain,
      });
      const legacyCertificate = new DnsValidatedCertificate(this, 'Cert', {
        domainName: distributionDomainName,
        hostedZone: legacyHostedZone,
        transparencyLoggingEnabled: true,
        cleanupRoute53Records: true,
        // For CloudFront the certificate must places in us-east-1
        region: 'us-east-1',
      });
      Validations.of(legacyCertificate).acknowledge(
        {
          id: 'AwsSolutions-L1',
          reason:
            'DnsValidatedCertificate requestor Lambda is framework-managed by aws-cdk-lib and updated through CDK upgrades.',
        },
        {
          id: 'Serverless-LambdaDefaultMemorySize',
          reason:
            'Certificate requestor runs briefly during provisioning; framework default memory is sufficient.',
        },
        {
          id: 'Serverless-LambdaDLQ',
          reason:
            'CloudFormation deployment events capture custom resource failures and retries for certificate provisioning.',
        },
        {
          id: 'Serverless-LambdaLatestVersion',
          reason:
            'Certificate requestor runtime lifecycle is owned by aws-cdk-lib internals, not application code.',
        },
        {
          id: 'Serverless-LambdaTracing',
          reason:
            'Certificate requestor executes only during deploy-time certificate orchestration; active tracing is optional.',
        },
        {
          id: 'AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole]',
          reason:
            'Certificate requestor role uses AWSLambdaBasicExecutionRole as part of CDK-managed custom resource implementation.',
        },
        {
          id: 'AwsSolutions-IAM5[Resource::*]',
          reason:
            'Certificate DNS validation provider requires wildcard-scoped permissions because Route53 and ACM operations are resolved dynamically.',
        },
      );
      const requestor = legacyCertificate.node.findChild('CertificateRequestorResource');
      if (!Resource.isResource(requestor)) {
        throw new Error('Legacy certificate requestor custom resource is missing.');
      }
      requestor.applyRemovalPolicy(RemovalPolicy.RETAIN);
    }

    // const versionArnReader = new SSMParameterReader(this, 'LambdaEdgeVersionArn', {
    //   parameterName: '/lambda-edge/sigv4-signer/version-arn',
    //   region: 'us-east-1', // Always us-east-1 for Lambda@Edge
    // });

    // const versionArn = versionArnReader.getParameterValue();
    // const sigv4SignerEdgeFunction = Version.fromVersionArn(
    //   this,
    //   'SigV4SignerEdgeFunction',
    //   versionArn,
    // );

    const s3BucketOrigin = S3BucketOrigin.withOriginAccessControl(assetsBucket);

    // @see https://securityheaders.com
    // @see https://observatory.mozilla.org
    // const responseHeadersPolicy = new ResponseHeadersPolicy(this, 'ResponseHeaderPolicy', {
    //   customHeadersBehavior: {
    //     customHeaders: [
    //       {
    //         header: 'Permissions-Policy',
    //         override: true,
    //         value: 'geolocation=(self), microphone=(), camera=(), fullscreen=(self), payment=()',
    //       },
    //     ],
    //   },
    //   securityHeadersBehavior: {
    //     contentSecurityPolicy: {
    //       contentSecurityPolicy: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' ${cspAllowedSources.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: blob:https://${domainName}/; font-src 'self'; connect-src 'self' ${cspAllowedSources.join(' ')}; frame-src 'self';`,
    //       override: true,
    //     },
    //     contentTypeOptions: { override: true },
    //     frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
    //     referrerPolicy: {
    //       override: true,
    //       referrerPolicy: HeadersReferrerPolicy.NO_REFERRER,
    //     },
    //     strictTransportSecurity: {
    //       // oxlint-disable-next-line no-magic-numbers
    //       accessControlMaxAge: Duration.days(200),
    //       includeSubdomains: true,
    //       override: true,
    //       preload: true,
    //     },
    //     xssProtection: { modeBlock: true, override: true, protection: true },
    //   },
    // });

    const origin =
      server.kind === 'api' ? new RestApiOrigin(server.api) : this.webFunctionOrigin(server.fn);

    const defaultBehavior = {
      allowedMethods: AllowedMethods.ALLOW_ALL,
      cachePolicy: CachePolicy.CACHING_DISABLED,
      // Disable compression to enable streaming responses (SSE, async generators)
      // CloudFront buffers the entire response when compression is enabled
      compress: false,
      origin,
      originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
      viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    };

    const staticAssetBehavior = {
      cachePolicy: CachePolicy.CACHING_OPTIMIZED,
      origin: s3BucketOrigin,
      viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    };

    // Build output and synced public/ files both live under /assets/* in S3.
    // scripts/sync-public-assets.ts merges public/assets/ after each Vite build.
    // Root files like manifest.json and robots.txt are served by Start routes.
    // Paths that miss /assets/* fall through to the SSR API.
    const staticAssetCacheBehaviors = {
      '/assets/*': staticAssetBehavior,
    };

    if (
      hasCloudFrontFreePlane &&
      Object.keys(staticAssetCacheBehaviors).length > CLOUDFRONT_FREE_PLAN_MAX_CACHE_BEHAVIORS
    ) {
      throw new Error(
        `Protected stage "${appStage}" exceeds CloudFront Free plan limit of ${CLOUDFRONT_FREE_PLAN_MAX_CACHE_BEHAVIORS.toString()} cache behaviors. Serve additional static paths through SSR routes instead.`,
      );
    }

    this.distribution = new Distribution(this, 'Distribution', {
      additionalBehaviors: staticAssetCacheBehaviors,
      comment: description,
      defaultBehavior,
      ...(domainConfig && {
        domainNames: domainConfig.domainNames,
        certificate: domainConfig.certificate,
      }),
      httpVersion: HttpVersion.HTTP3,
    });

    Validations.of(this.distribution).acknowledge(
      {
        id: 'AwsSolutions-CFR1',
        reason: 'Geo restrictions not required for demo.',
      },
      {
        id: 'AwsSolutions-CFR2',
        reason: 'main/prod use external WebACL; WAF applied at CloudFront level.',
      },
      {
        id: 'AwsSolutions-CFR3',
        reason: 'Access logging optional for demo; main/prod use external WAF.',
      },
      {
        id: 'AwsSolutions-CFR4',
        reason:
          'Stages without a public hostname use the CloudFront default certificate. Prod uses an ACM ECDSA P-384 certificate and TLS 1.2. The default certificate cannot enforce a minimum protocol.',
      },
    );

    if (server.kind === 'web') {
      server.fn.endpoint.grants.invoke(
        new ServicePrincipal('cloudfront.amazonaws.com', {
          conditions: {
            ArnLike: {
              'AWS:SourceArn': this.distribution.distributionArn,
            },
          },
        }),
      );
    }

    if (hasCloudFrontFreePlane && attachProtectedWebAcl) {
      const cfnDistribution = this.distribution.node.defaultChild;
      if (!(cfnDistribution instanceof CfnDistribution)) {
        throw new Error('Expected the CloudFront distribution L1 resource.');
      }

      // Protected stages keep the console-managed WebACL. A distribution that is
      // not in the stack yet copies the WebACL from one that already is.
      preserveProtectedStageWebAcl(this, cfnDistribution);
    }

    // Create Route53 A record for prod stage.
    if (isProd && domainConfig) {
      const hostedZone = HostedZone.fromLookup(this, 'HostedZoneForRecord', {
        domainName: baseDomain,
      });

      const recordName =
        distributionDomainName === baseDomain
          ? undefined
          : distributionDomainName.slice(0, -(baseDomain.length + 1));

      new ARecord(this, 'AliasRecord', {
        ...(recordName && { recordName }),
        zone: hostedZone,
        target: RecordTarget.fromAlias(new CloudFrontTarget(this.distribution)),
      });
    }
  }

  /**
   * Home-region web function endpoints accept only SigV4 `always-amz-auth`.
   * CloudFront signs in a dedicated header and leaves the viewer Authorization header intact.
   */
  private webFunctionOrigin(webappWebFunction: WebFunction): IOrigin {
    const webFunctionOac = new FunctionUrlOriginAccessControl(this, 'WebFunctionOac', {
      signing: Signing.SIGV4_ALWAYS_AMZ_AUTH,
    });

    return new HttpOrigin(webappWebFunction.endpoint.domainName, {
      originAccessControlId: webFunctionOac.originAccessControlId,
      // Match the admin web function timeout. The public webapp uses RestApiOrigin
      // and keeps the 30s CloudFront default. Above 60s needs a quota increase.
      readTimeout: Duration.seconds(ADMIN_REQUEST_TIMEOUT_SECONDS),
    });
  }
}
