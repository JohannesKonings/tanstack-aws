#!/usr/bin/env node
import { execSync } from 'node:child_process';
import { Mixins, RemovalPolicies, Tags, Validations } from 'aws-cdk-lib';
import { mixins as s3Mixins } from 'aws-cdk-lib/aws-s3';
import { AwsSolutionsChecks, ServerlessChecks } from 'cdk-nag';
import {
  APPLICATION_RESOURCE_SCOPE_TAG_VALUE,
  RESOURCE_SCOPE_TAG_KEY,
} from '../../../lib/resource-tags.ts';
import { resolveStageLifecycle, resolveStageName } from '../../../lib/stage-name.ts';
import { GLOBAL_SERVICES_REGION, WORKLOAD_REGION } from '../../../lib/workload-region.ts';
import { createCdkApp } from '../lib/cdk-app.ts';
import { GlobalServicesStack } from '../lib/global-services-stack.ts';
import { TanstackAwsStack } from '../lib/tanstack-aws.ts';

const workloadAccount = process.env.AWS_ACCOUNT_ID ?? process.env.CDK_DEFAULT_ACCOUNT;

const app = createCdkApp();
Tags.of(app).add(RESOURCE_SCOPE_TAG_KEY, APPLICATION_RESOURCE_SCOPE_TAG_VALUE);

const resolveLocalGitBranch = (): string | undefined => {
  try {
    const branchName = execSync('git rev-parse --abbrev-ref HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return branchName && branchName !== 'HEAD' ? branchName : undefined;
  } catch {
    return undefined;
  }
};

const stageSource =
  process.env.APP_STAGE ??
  process.env.GITHUB_HEAD_REF ??
  process.env.GITHUB_REF_NAME ??
  resolveLocalGitBranch();

const appStage = resolveStageName(stageSource, {
  fallbackStage: 'dev',
  lifecycle: 'permanent',
});
// Lifecycle is read from STAGE_CONFIG. `dev` and branch stages are ephemeral,
// so cleanup below destroys the stack. Permanent stages keep Retain.
const appLifecycle = resolveStageLifecycle(appStage);

// oxlint-disable-next-line no-console
console.log(`Deploying to stage: ${appStage} in region: ${WORKLOAD_REGION}`);

// Every stage gets the same stacks. The viewer-certificate construct creates
// certificates only when the stage has a custom domain (prod).
const globalServices = new GlobalServicesStack(app, `TanstackAwsStack-${appStage}-GlobalServices`, {
  adminDomainName: 'admin.tanstack-aws-examples.com',
  appStage,
  env: { account: workloadAccount, region: GLOBAL_SERVICES_REGION },
  webappDomainName: 'tanstack-aws-examples.com',
});

const workload = new TanstackAwsStack(app, `TanstackAwsStack-${appStage}`, {
  appStage,
  env: { account: workloadAccount, region: WORKLOAD_REGION },
  ...(globalServices.certificates ? { viewerCertificates: globalServices.certificates } : {}),
});

workload.addStackDependency(globalServices);

Validations.of(app).addPlugins(
  new AwsSolutionsChecks(app, { verbose: true }),
  new ServerlessChecks(app, { verbose: true }),
);

if (appLifecycle === 'ephemeral') {
  RemovalPolicies.of(app).destroy();
  Mixins.of(app).apply(new s3Mixins.BucketAutoDeleteObjects());
}
