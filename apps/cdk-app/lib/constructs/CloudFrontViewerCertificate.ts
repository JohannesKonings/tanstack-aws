import { App, Stack as CdkStack, ReferenceStrength, type Stack, Validations } from 'aws-cdk-lib';
import {
  Certificate,
  CertificateValidation,
  KeyAlgorithm,
} from 'aws-cdk-lib/aws-certificatemanager';
import { HostedZone, type IHostedZone } from 'aws-cdk-lib/aws-route53';
import type { Construct } from 'constructs';
import { GLOBAL_SERVICES_REGION } from '../../../../lib/workload-region.ts';

const VIEWER_HOSTED_ZONE_NAME = 'tanstack-aws-examples.com';

// `DnsValidatedCertificate` accepts `keyAlgorithm` and then ignores it, so the
// viewer certificate has to be an `AWS::CertificateManager::Certificate`.
// CloudFront only attaches certificates that live in us-east-1. The workload
// stack is us-east-2, so the certificate is a separate stack. The reference is
// weak (`Fn::GetStackOutput`) and is not a CloudFormation export: an export of
// the certificate ARN cannot change while CloudFront imports it, which blocks
// replacing the certificate.
//
// Construct ids start with `P384` so this is a new resource, not an in-place
// edit of the old `Cert` custom resource. CloudFormation creates this
// certificate, the workload stack points the distribution at it, then deletes
// the old custom resource. A later key-algorithm change needs another new
// construct id. Replacing `KeyAlgorithm` on this resource deletes the cert
// from the us-east-1 stack before CloudFront is updated.

const hostedZones = new WeakMap<Stack, IHostedZone>();
const acknowledgedWeakReference = new WeakSet<Stack>();

const hostedZoneFor = (scope: Stack): IHostedZone => {
  const existing = hostedZones.get(scope);
  if (existing) {
    return existing;
  }

  const hostedZone = HostedZone.fromLookup(scope, 'HostedZone', {
    domainName: VIEWER_HOSTED_ZONE_NAME,
  });
  hostedZones.set(scope, hostedZone);
  return hostedZone;
};

const viewerCertificateStack = (workload: Stack): Stack => {
  if (workload.region === GLOBAL_SERVICES_REGION) {
    return workload;
  }

  const app = App.of(workload);
  if (!app) {
    throw new Error('CloudFront viewer certificates must be created under a CDK app.');
  }

  const id = `${workload.stackName}-ViewerCertificates`;
  const existing = app.node.tryFindChild(id);
  if (existing instanceof CdkStack) {
    return existing;
  }

  return new CdkStack(app, id, {
    env: { account: workload.account, region: GLOBAL_SERVICES_REGION },
    description: `ECDSA P-384 CloudFront viewer certificates for ${workload.stackName}`,
  });
};

const certificateConstructId = (domainName: string): string => {
  const suffix = domainName
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  return `P384${suffix}`;
};

export const cloudFrontViewerCertificate = (scope: Construct, domainName: string): Certificate => {
  const workload = CdkStack.of(scope);
  const certificateStack = viewerCertificateStack(workload);
  if (certificateStack !== workload && !acknowledgedWeakReference.has(workload)) {
    // Context cannot be set after the workload stack has children. The
    // certificate itself is marked weak below; this acknowledges the app-wide
    // default warning that would otherwise claim the reference is strong.
    Validations.of(workload).acknowledge({
      id: 'Annotation::@aws-cdk/core:crossStackReferencesDefaultStrong',
      reason:
        'The CloudFront viewer certificate is referenced with ReferenceStrength.WEAK. There is no CloudFormation export to block certificate replacement.',
    });
    acknowledgedWeakReference.add(workload);
  }

  const certificate = new Certificate(certificateStack, certificateConstructId(domainName), {
    domainName,
    keyAlgorithm: KeyAlgorithm.EC_SECP384R1,
    transparencyLoggingEnabled: true,
    validation: CertificateValidation.fromDns(hostedZoneFor(certificateStack)),
  });
  certificate.applyCrossStackReferenceStrength(ReferenceStrength.WEAK);
  return certificate;
};
