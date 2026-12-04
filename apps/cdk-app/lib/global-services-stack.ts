import { Aspects, CfnResource, ReferenceStrength, Stack, type StackProps } from 'aws-cdk-lib';
import {
  Certificate,
  CertificateValidation,
  type ICertificate,
  KeyAlgorithm,
} from 'aws-cdk-lib/aws-certificatemanager';
import { HostedZone } from 'aws-cdk-lib/aws-route53';
import type { Construct, IConstruct } from 'constructs';

const VIEWER_HOSTED_ZONE_NAME = 'tanstack-aws-examples.com';

export type CloudFrontViewerCertificates = {
  readonly webapp: ICertificate;
  readonly admin: ICertificate;
};

type GlobalServicesStackProps = StackProps & {
  readonly webappDomainName: string;
  readonly adminDomainName: string;
};

// Every resource in this stack is referenced with ReferenceStrength.WEAK.
// A CloudFormation export cannot change while a workload stack imports it,
// which blocks replacing the certificate. Fn::GetStackOutput has no export.
class WeakCrossStackReferences {
  visit(node: IConstruct): void {
    if (CfnResource.isCfnResource(node)) {
      node.applyCrossStackReferenceStrength(ReferenceStrength.WEAK);
    }
  }
}

// `DnsValidatedCertificate` accepts `keyAlgorithm` and then ignores it, so the
// viewer certificate is an `AWS::CertificateManager::Certificate`.
//
// Construct ids start with `P384` so this is a new resource, not an in-place
// edit of the old `Cert` custom resource. CloudFormation creates this
// certificate, the workload stack points the distribution at it, then a later
// change can delete the old one. A later key-algorithm change needs another
// new construct id. Replacing `KeyAlgorithm` on this resource deletes the cert
// while CloudFront still uses it.

const certificateConstructId = (domainName: string): string => {
  const suffix = domainName
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  return `P384${suffix}`;
};

/**
 * us-east-1 resources that cannot live in the workload region.
 * Holds the CloudFront viewer certificates today. Later home for other
 * us-east-1-only resources, such as CloudFront log buckets.
 * Constructed from the app entry. Constructs do not create this stack.
 */
export class GlobalServicesStack extends Stack {
  readonly certificates: CloudFrontViewerCertificates;

  constructor(scope: Construct, id: string, props: GlobalServicesStackProps) {
    super(scope, id, {
      ...props,
      description:
        'us-east-1 global services. CloudFront viewer certificates now; other us-east-1-only resources, such as CloudFront log buckets, later.',
    });

    Aspects.of(this).add(new WeakCrossStackReferences());

    const hostedZone = HostedZone.fromLookup(this, 'HostedZone', {
      domainName: VIEWER_HOSTED_ZONE_NAME,
    });

    const certificateFor = (domainName: string): Certificate => {
      const certificate = new Certificate(this, certificateConstructId(domainName), {
        domainName,
        keyAlgorithm: KeyAlgorithm.EC_SECP384R1,
        transparencyLoggingEnabled: true,
        validation: CertificateValidation.fromDns(hostedZone),
      });
      certificate.applyCrossStackReferenceStrength(ReferenceStrength.WEAK);
      return certificate;
    };

    this.certificates = {
      webapp: certificateFor(props.webappDomainName),
      admin: certificateFor(props.adminDomainName),
    };
  }
}
