import { Stack, type StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { StackAnchor } from './constructs/StackAnchor.ts';
import {
  type CloudFrontViewerCertificateSet,
  ViewerCertificate,
} from './constructs/ViewerCertificate.ts';

export type { CloudFrontViewerCertificateSet } from './constructs/ViewerCertificate.ts';

type GlobalServicesStackProps = StackProps & {
  readonly appStage: string;
  readonly webappDomainName: string;
  readonly adminDomainName: string;
};

/**
 * us-east-1 resources that cannot live in the workload region.
 * The app entry creates this stack for every stage. This class only
 * instantiates constructs. Those constructs decide which resources the stage
 * needs. Later home for other us-east-1-only resources, such as CloudFront log buckets.
 */
export class GlobalServicesStack extends Stack {
  readonly certificates?: CloudFrontViewerCertificateSet;

  constructor(scope: Construct, id: string, props: GlobalServicesStackProps) {
    super(scope, id, {
      ...props,
      description:
        'us-east-1 global services. CloudFront viewer certificates for stages with a custom domain; other us-east-1-only resources, such as CloudFront log buckets, later.',
    });

    new StackAnchor(this, 'StackAnchor');
    const viewerCertificate = new ViewerCertificate(this, 'ViewerCertificate', {
      adminDomainName: props.adminDomainName,
      appStage: props.appStage,
      webappDomainName: props.webappDomainName,
    });
    this.certificates = viewerCertificate.certificates;
  }
}
