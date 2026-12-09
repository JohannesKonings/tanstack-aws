import { z } from 'zod';

const AWS_ACCOUNT_ID_PATTERN = /^\d{12}$/;
const AWS_REGION_PATTERN = /^[a-z]{2}(?:-[a-z]+)+-\d$/;
const IAM_ROLE_ARN_PATTERN = /^arn:aws[a-zA-Z-]*:iam::\d{12}:role\/[\w+=,.@/-]+$/;
const SSO_ROLE_NAME_PATTERN = /^AWSReservedSSO_[\w+=,.@-]{1,64}$/;
const DB_CLUSTER_SNAPSHOT_ARN_PATTERN =
  /^arn:aws[a-zA-Z-]*:rds:[a-z0-9-]+:\d{12}:cluster-snapshot:\S+$/;
/** JSON key in the us-east-2 `envs` secret. Varlock loads it, and the role trust references it. */
export const OPS_AGENT_MONITORING_ACCOUNT_ID_ENV = 'OPS_AGENT_MONITORING_ACCOUNT_ID' as const;
/**
 * Region of the ops-account Ops Agent spaces.
 * The source ARN uses this constant. It is not the stack's region.
 */
export const OPS_AGENT_SPACE_REGION = 'us-east-2' as const;

function optionalEnvString(value: unknown): unknown {
  return value === undefined || value === null || value === '' ? undefined : value;
}

function requiredEnv(
  name:
    | 'AWS_ACCOUNT_ID'
    | 'CLOUDWATCH_OMNI_ADMIN_ROLE'
    | 'API_CURSOR_SUB'
    | 'DB_FROM_SNAPSHOT_ARN'
    | typeof OPS_AGENT_MONITORING_ACCOUNT_ID_ENV,
) {
  return z.preprocess(
    (value) => value ?? '',
    z.string().trim().min(1, `Missing required environment variable: ${name}`),
  );
}

export const accountSetupEnvSchema = z
  .object({
    AWS_ACCOUNT_ID: requiredEnv('AWS_ACCOUNT_ID').pipe(
      z
        .string()
        .regex(AWS_ACCOUNT_ID_PATTERN, 'AWS_ACCOUNT_ID must be a 12-digit AWS account ID')
        .describe('12-digit AWS account ID, for example 123456789012'),
    ),
    AWS_REGION: z.preprocess(
      optionalEnvString,
      z
        .string()
        .regex(AWS_REGION_PATTERN, 'AWS_REGION must look like an AWS region, for example us-east-2')
        .describe('Optional AWS region identifier, for example us-east-2 or eu-central-1')
        .optional(),
    ),
    CLOUDWATCH_OMNI_ADMIN_ROLE: requiredEnv('CLOUDWATCH_OMNI_ADMIN_ROLE').pipe(
      z
        .string()
        .describe('CloudWatch Omni space admin. An IAM role ARN, or an AWSReservedSSO role name.'),
    ),
    API_CURSOR_SUB: requiredEnv('API_CURSOR_SUB').pipe(
      z.string().superRefine((value, ctx) => {
        const message = oidcSubjectError(value);
        if (message) {
          ctx.addIssue({ code: 'custom', message });
        }
      }),
    ),
    DB_FROM_SNAPSHOT_ARN: requiredEnv('DB_FROM_SNAPSHOT_ARN').pipe(
      z
        .string()
        .regex(
          DB_CLUSTER_SNAPSHOT_ARN_PATTERN,
          'DB_FROM_SNAPSHOT_ARN must be an RDS cluster snapshot ARN',
        )
        .describe('Aurora cluster snapshot ARN encrypted with the account key.'),
    ),
    OPS_AGENT_MONITORING_ACCOUNT_ID: requiredEnv(OPS_AGENT_MONITORING_ACCOUNT_ID_ENV).pipe(
      z.string().superRefine((value, ctx) => {
        const message = opsAgentMonitoringAccountIdError(value);
        if (message) {
          ctx.addIssue({ code: 'custom', message });
        }
      }),
    ),
  })
  .transform((env, ctx) => {
    const adminRoleArn = cloudWatchOmniAdminRoleArn(
      env.CLOUDWATCH_OMNI_ADMIN_ROLE,
      env.AWS_ACCOUNT_ID,
    );
    if (!adminRoleArn) {
      ctx.addIssue({
        code: 'custom',
        message:
          'CLOUDWATCH_OMNI_ADMIN_ROLE must be an IAM role ARN or an AWSReservedSSO role name',
        path: ['CLOUDWATCH_OMNI_ADMIN_ROLE'],
      });
      return z.NEVER;
    }

    return {
      AWS_ACCOUNT_ID: env.AWS_ACCOUNT_ID,
      AWS_REGION: env.AWS_REGION,
      CLOUDWATCH_OMNI_ADMIN_ROLE_ARN: adminRoleArn,
      API_CURSOR_SUB: env.API_CURSOR_SUB,
      DB_FROM_SNAPSHOT_ARN: env.DB_FROM_SNAPSHOT_ARN,
      OPS_AGENT_MONITORING_ACCOUNT_ID: env.OPS_AGENT_MONITORING_ACCOUNT_ID,
    };
  });

export type AccountSetupEnv = z.output<typeof accountSetupEnvSchema>;

/** IAM role ARN for the Omni space admin named by CLOUDWATCH_OMNI_ADMIN_ROLE. */
export function cloudWatchOmniAdminRoleArn(
  role: string | undefined,
  accountId: string,
): string | undefined {
  const trimmed = role?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (IAM_ROLE_ARN_PATTERN.test(trimmed)) {
    return trimmed;
  }
  if (SSO_ROLE_NAME_PATTERN.test(trimmed)) {
    return `arn:aws:iam::${accountId}:role/aws-reserved/sso.amazonaws.com/${trimmed}`;
  }
  return undefined;
}
export const githubActionsOidcConfig = {
  oidcUrl: 'https://token.actions.githubusercontent.com',
  oidcAudience: 'sts.amazonaws.com',
  allowedRepository: 'JohannesKonings/tanstack-aws',
  allowedRepositorySub: 'repo:JohannesKonings/tanstack-aws:*',
} as const;
export type GitHubActionsOidcConfig = typeof githubActionsOidcConfig;

/**
 * Cursor OIDC issuer for Cloud Agent tokens.
 * Discovery: https://api.cursor.com/.well-known/openid-configuration
 * JWKS: https://api.cursor.com/keys
 */
export const cursorOidcConfig = {
  oidcUrl: 'https://api.cursor.com',
  oidcAudience: 'sts.amazonaws.com',
} as const;

export type CursorOidcConfig = {
  readonly oidcUrl: string;
  readonly oidcAudience: string;
  readonly allowedSubject: string;
};

const EXACT_OIDC_SUBJECT_PATTERN = /^[^\s*?]+$/;

export function exactCursorOidcSubject(subject: string): string {
  const message = oidcSubjectError(subject);
  if (message) {
    throw new Error(message);
  }
  return subject;
}

/**
 * Ops account id allowed to assume `DevOpsAgentRole-SecondaryAccount`.
 * Throws when the value is not 12 digits. The message does not echo the value.
 */
export function opsAgentMonitoringAccountId(monitoringAccountId: string): string {
  const message = opsAgentMonitoringAccountIdError(monitoringAccountId);
  if (message) {
    throw new Error(message);
  }
  return monitoringAccountId.trim();
}

function opsAgentMonitoringAccountIdError(monitoringAccountId: string): string | undefined {
  if (!AWS_ACCOUNT_ID_PATTERN.test(monitoringAccountId.trim())) {
    return 'OPS_AGENT_MONITORING_ACCOUNT_ID must be a 12-digit AWS account ID.';
  }
  return undefined;
}

function oidcSubjectError(subject: string): string | undefined {
  if (!EXACT_OIDC_SUBJECT_PATTERN.test(subject)) {
    return `API_CURSOR_SUB must be an exact OIDC sub with no whitespace or wildcards. Received ${JSON.stringify(subject)}.`;
  }
  return undefined;
}

type AccountSetupEnvFallbackSource =
  | 'CDK_DEFAULT_ACCOUNT'
  | 'CDK_DEFAULT_REGION'
  | 'AWS_DEFAULT_REGION';
type AccountSetupEnvSource = Partial<
  Record<
    keyof AccountSetupEnv | 'CLOUDWATCH_OMNI_ADMIN_ROLE' | AccountSetupEnvFallbackSource,
    string | undefined
  >
>;

export type SecurityAgentGithubIntegrationEnv = {
  readonly integrationId: string;
  readonly providerResourceId: string;
  readonly branch: string;
};

/**
 * Optional GitHub integration for the Security Agent pentest.
 * Both values come from the console after the repository is connected.
 * Omit both until then. Setting only one fails synthesis.
 */
export function resolveSecurityAgentGithubIntegration(
  env: {
    SECURITY_AGENT_GITHUB_INTEGRATION_ID?: string;
    SECURITY_AGENT_GITHUB_PROVIDER_RESOURCE_ID?: string;
  } = process.env,
): SecurityAgentGithubIntegrationEnv | undefined {
  const integrationId = env.SECURITY_AGENT_GITHUB_INTEGRATION_ID?.trim() ?? '';
  const providerResourceId = env.SECURITY_AGENT_GITHUB_PROVIDER_RESOURCE_ID?.trim() ?? '';
  if (integrationId.length === 0 && providerResourceId.length === 0) {
    return undefined;
  }
  if (integrationId.length === 0 || providerResourceId.length === 0) {
    throw new Error(
      'Set both SECURITY_AGENT_GITHUB_INTEGRATION_ID and SECURITY_AGENT_GITHUB_PROVIDER_RESOURCE_ID, or neither.',
    );
  }
  return { integrationId, providerResourceId, branch: 'main' };
}

export function resolveAccountSetupEnv(
  env: AccountSetupEnvSource = process.env as AccountSetupEnvSource,
): AccountSetupEnv {
  const envWithFallbacks = {
    AWS_ACCOUNT_ID: env.AWS_ACCOUNT_ID ?? env.CDK_DEFAULT_ACCOUNT,
    AWS_REGION: env.AWS_REGION ?? env.CDK_DEFAULT_REGION ?? env.AWS_DEFAULT_REGION ?? undefined,
    CLOUDWATCH_OMNI_ADMIN_ROLE: env.CLOUDWATCH_OMNI_ADMIN_ROLE,
    API_CURSOR_SUB: env.API_CURSOR_SUB,
    DB_FROM_SNAPSHOT_ARN: env.DB_FROM_SNAPSHOT_ARN,
    OPS_AGENT_MONITORING_ACCOUNT_ID: env.OPS_AGENT_MONITORING_ACCOUNT_ID,
  };

  const parsedEnv = accountSetupEnvSchema.safeParse(envWithFallbacks);

  if (!parsedEnv.success) {
    throw new Error(parsedEnv.error.issues[0]?.message ?? 'Invalid environment');
  }

  return parsedEnv.data;
}
