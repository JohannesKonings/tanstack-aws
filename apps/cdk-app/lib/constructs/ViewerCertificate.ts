import {
  Certificate,
  CertificateValidation,
  type ICertificate,
  KeyAlgorithm,
} from 'aws-cdk-lib/aws-certificatemanager';
import { HostedZone } from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';
import { PRODUCTION_STAGE } from '../../../../lib/stage-name.ts';

const VIEWER_HOSTED_ZONE_NAME = 'tanstack-aws-examples.com';

export type CloudFrontViewerCertificateSet = {
  readonly webapp: ICertificate;
  readonly admin: ICertificate;
};

type ViewerCertificateProps = {
  readonly appStage: string;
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

const certificateConstructId = (domainName: string): string => {
  const suffix = domainName
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  return `P384${suffix}`;
};

/**
 * P-384 CloudFront viewer certificates. Creates them only for a stage with a
 * custom domain. Today that is prod. Other stages keep the CloudFront default
 * certificate.
 */
export class ViewerCertificate extends Construct {
  readonly certificates?: CloudFrontViewerCertificateSet;

  constructor(scope: Construct, id: string, props: ViewerCertificateProps) {
    super(scope, id);

    if (props.appStage !== PRODUCTION_STAGE) {
      return;
    }

    const hostedZone = HostedZone.fromLookup(this, 'HostedZone', {
      domainName: VIEWER_HOSTED_ZONE_NAME,
    });

    const certificateFor = (domainName: string): Certificate =>
      new Certificate(this, certificateConstructId(domainName), {
        domainName,
        keyAlgorithm: KeyAlgorithm.EC_SECP384R1,
        transparencyLoggingEnabled: true,
        validation: CertificateValidation.fromDns(hostedZone),
      });

    this.certificates = {
      webapp: certificateFor(props.webappDomainName),
      admin: certificateFor(props.adminDomainName),
    };
  }
}
