import { Validations } from 'aws-cdk-lib';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { PRODUCTION_STAGE } from '../../../../lib/stage-name.ts';

/** Lambda env var. The value is the secret ARN. The JSON stays in Secrets Manager. */
export const ADMIN_AUTH_SECRET_ARN_ENV = 'ADMIN_AUTH_SECRET_ARN';

/** JSON keys stored in the admin auth secret. The Lambda reads them at runtime. */
export const ADMIN_AUTH_SECRET_KEYS = [
  'BETTER_AUTH_SECRET',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'MICROSOFT_CLIENT_ID',
  'MICROSOFT_CLIENT_SECRET',
  'MICROSOFT_TENANT_ID',
] as const;

const PLACEHOLDER_SECRET = {
  BETTER_AUTH_SECRET: 'replace-me-with-32-plus-characters',
  GITHUB_CLIENT_ID: 'replace-me',
  GITHUB_CLIENT_SECRET: 'replace-me',
  MICROSOFT_CLIENT_ID: 'replace-me',
  MICROSOFT_CLIENT_SECRET: 'replace-me',
  MICROSOFT_TENANT_ID: 'replace-me',
} as const satisfies Record<(typeof ADMIN_AUTH_SECRET_KEYS)[number], string>;

/** Public production admin origin. Other stages use the CloudFront domain at request time. */
export const PRODUCTION_ADMIN_AUTH_BASE_URL = 'https://admin.tanstack-aws-examples.com';

type AdminAuthProps = {
  appStage: string;
};

type AdminAuthReader = {
  addToRolePolicy(statement: PolicyStatement): void;
};

/**
 * Placeholder Secrets Manager secret for admin OAuth.
 * CloudFormation writes the generated JSON once. Replace that JSON out of band;
 * later deploys do not put the placeholder back. The function receives the ARN
 * and reads the JSON at runtime.
 */
export class AdminAuth extends Construct {
  readonly environment: Record<string, string>;
  private readonly secret: Secret;

  constructor(scope: Construct, id: string, props: AdminAuthProps) {
    super(scope, id);

    const secret = new Secret(this, 'Secret', {
      description:
        'Webapp admin Better Auth settings. Replace the generated JSON out of band. See docs/admin-auth.md.',
      generateSecretString: {
        generateStringKey: 'unused',
        secretStringTemplate: JSON.stringify(PLACEHOLDER_SECRET),
      },
      secretName: `tanstack-aws/${props.appStage}/webapp-admin/auth`,
    });
    Validations.of(secret).acknowledge({
      id: 'AwsSolutions-SMG4',
      reason:
        'The auth secret and OAuth client secrets are rotated in GitHub and Entra, then pasted into this secret. A rotation function would overwrite that JSON.',
    });
    this.secret = secret;

    // The AWS managed key aws/secretsmanager encrypts this secret, so GetSecretValue
    // does not need kms:Decrypt. The admin role can already decrypt alias/account
    // for the Aurora secret if this secret is later moved onto that key.
    this.environment = {
      [ADMIN_AUTH_SECRET_ARN_ENV]: secret.secretArn,
    };
    if (props.appStage === PRODUCTION_STAGE) {
      this.environment.BETTER_AUTH_URL = PRODUCTION_ADMIN_AUTH_BASE_URL;
    }
  }

  /** Lets the admin function call GetSecretValue on this secret. */
  grantRead(fn: AdminAuthReader): void {
    fn.addToRolePolicy(
      new PolicyStatement({
        actions: ['secretsmanager:GetSecretValue'],
        effect: Effect.ALLOW,
        resources: [this.secret.secretArn],
      }),
    );
  }
}
