import { ReferenceStrength, Stack, type StackProps } from 'aws-cdk-lib';
import {
  Certificate,
  CertificateValidation,
  type ICertificate,
  KeyAlgorithm,
} from 'aws-cdk-lib/aws-certificatemanager';
import { HostedZone } from 'aws-cdk-lib/aws-route53';
import type { Construct } from 'constructs';

const VIEWER_HOSTED_ZONE_NAME = 'tanstack-aws-examples.com';

export type CloudFrontViewerCertificates = {
  readonly webapp: ICertificate;
  readonly admin: ICertificate;
};

type ViewerCertificatesStackProps = StackProps & {
  readonly webappDomainName: string;
  readonly adminDomainName: string;
};

// `DnsValidatedCertificate` accepts `keyAlgorithm` and then ignores it, so the
// viewer certificate is an `AWS::CertificateManager::Certificate`.
//
// Construct ids start with `P384` so this is a new resource, not an in-place
// edit of the old `Cert` custom resource. CloudFormation creates this
// certificate, the workload stack points the distribution at it, then a later
// change can delete the old one. A later key-algorithm change needs another
// new construct id. Replacing `KeyAlgorithm` on this resource deletes the cert
// while CloudFront still uses it.
//
// The reference is weak (`Fn::GetStackOutput`) and is not a CloudFormation
// export. An export of the certificate ARN cannot change while CloudFront
// imports it, which blocks replacing the certificate.

const certificateConstructId = (domainName: string): string => {
  const suffix = domainName
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  return `P384${suffix}`;
};

export class ViewerCertificatesStack extends Stack {
  readonly certificates: CloudFrontViewerCertificates;

  constructor(scope: Construct, id: string, props: ViewerCertificatesStackProps) {
    super(scope, id, props);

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
