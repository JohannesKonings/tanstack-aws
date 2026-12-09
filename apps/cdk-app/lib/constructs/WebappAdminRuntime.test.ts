import { App, Stack } from 'aws-cdk-lib';
import { describe, expect, it } from 'vite-plus/test';
import {
  webFunctionMaxEnvironmentsForStage,
  webFunctionRateLimitForStage,
} from '../lambda-reserved-concurrency.ts';
import { synthesizeWorkloadStack } from '../testing/synthesize-workload-stack.ts';
import {
  ADMIN_AUTH_SECRET_ARN_ENV,
  ADMIN_AUTH_SECRET_KEYS,
  AdminAuth,
  PRODUCTION_ADMIN_AUTH_BASE_URL,
} from './AdminAuth.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const resourcesOf = (template: unknown): Record<string, Record<string, unknown>> => {
  if (!isRecord(template) || !isRecord(template.Resources)) {
    throw new Error('Synthesized template has no Resources');
  }

  const resources: Record<string, Record<string, unknown>> = {};
  for (const [logicalId, resource] of Object.entries(template.Resources)) {
    if (!isRecord(resource) || typeof resource.Type !== 'string') {
      throw new Error(`Resource ${logicalId} is missing Type`);
    }
    resources[logicalId] = resource;
  }
  return resources;
};

const logicalRoleId = (role: unknown): string | undefined => {
  if (typeof role === 'string') return role;
  if (!isRecord(role)) return undefined;

  const attribute = role['Fn::GetAtt'];
  if (Array.isArray(attribute) && typeof attribute[0] === 'string') return attribute[0];

  return typeof role.Ref === 'string' ? role.Ref : undefined;
};

const pushActions = (actions: string[], statement: unknown): void => {
  if (!isRecord(statement)) return;
  const action = statement.Action;
  if (typeof action === 'string') {
    actions.push(action);
    return;
  }
  if (Array.isArray(action)) {
    for (const entry of action) {
      if (typeof entry === 'string') actions.push(entry);
    }
  }
};

const statementsForRole = (
  resources: Record<string, Record<string, unknown>>,
  roleId: string,
): Record<string, unknown>[] => {
  const statements: Record<string, unknown>[] = [];
  const push = (statement: unknown): void => {
    if (isRecord(statement)) statements.push(statement);
  };

  for (const [logicalId, resource] of Object.entries(resources)) {
    if (!isRecord(resource.Properties)) continue;

    if (resource.Type === 'AWS::IAM::Role' && logicalId === roleId) {
      const inlinePolicies = resource.Properties.Policies;
      if (!Array.isArray(inlinePolicies)) continue;
      for (const policy of inlinePolicies) {
        if (!isRecord(policy) || !isRecord(policy.PolicyDocument)) continue;
        const roleStatements = policy.PolicyDocument.Statement;
        if (!Array.isArray(roleStatements)) continue;
        for (const statement of roleStatements) push(statement);
      }
    }

    if (resource.Type !== 'AWS::IAM::Policy') continue;
    const roles = resource.Properties.Roles;
    if (!Array.isArray(roles) || !roles.some((role) => logicalRoleId(role) === roleId)) continue;
    const document = resource.Properties.PolicyDocument;
    if (!isRecord(document) || !Array.isArray(document.Statement)) continue;
    for (const statement of document.Statement) push(statement);
  }

  return statements;
};

const actionsForRole = (
  resources: Record<string, Record<string, unknown>>,
  roleId: string,
): string[] => {
  const actions: string[] = [];
  for (const statement of statementsForRole(resources, roleId)) {
    pushActions(actions, statement);
  }
  return actions;
};

const roleIdFromCompute = (resource: Record<string, unknown>, label: string): string => {
  if (!isRecord(resource.Properties)) {
    throw new Error(`${label} is missing Properties`);
  }
  const roleId = logicalRoleId(resource.Properties.Role);
  if (!roleId) throw new Error(`${label} is missing a role`);
  return roleId;
};

const webFunctionRoleId = (resources: Record<string, Record<string, unknown>>): string => {
  const revision = Object.values(resources).find(
    (resource) => resource.Type === 'AWS::Lambda::WebFunctionRevision',
  );
  if (!revision || !isRecord(revision.Properties) || !isRecord(revision.Properties.ServiceConfig)) {
    throw new Error('Synthesized template has no web function revision');
  }
  const roleId = logicalRoleId(revision.Properties.ServiceConfig.ExecutionRoleArn);
  if (!roleId) throw new Error('Web function revision is missing an execution role');
  return roleId;
};

const publicWebappFunction = (
  resources: Record<string, Record<string, unknown>>,
): Record<string, unknown> => {
  const found = Object.values(resources).find((resource) => {
    if (resource.Type !== 'AWS::Lambda::Function' || !isRecord(resource.Properties)) return false;
    const environment = resource.Properties.Environment;
    return (
      isRecord(environment) &&
      isRecord(environment.Variables) &&
      'AURORA_CLUSTER_ARN' in environment.Variables &&
      resource.Properties.Handler === 'index.handler'
    );
  });
  if (!found) throw new Error('Synthesized template has no public webapp function');
  return found;
};

const endpointProperties = (
  resources: Record<string, Record<string, unknown>>,
): Record<string, unknown> => {
  const endpoint = Object.values(resources).find(
    (resource) => resource.Type === 'AWS::Lambda::WebFunctionEndpoint',
  );
  if (!endpoint || !isRecord(endpoint.Properties)) {
    throw new Error('Synthesized template has no web function endpoint');
  }
  return endpoint.Properties;
};

const hasActionPrefix = (actions: string[], prefix: string): boolean =>
  actions.some((action) => action.startsWith(prefix));

const webFunctionTimeoutSeconds = (resources: Record<string, Record<string, unknown>>): unknown => {
  const revision = Object.values(resources).find(
    (resource) => resource.Type === 'AWS::Lambda::WebFunctionRevision',
  );
  if (!revision || !isRecord(revision.Properties) || !isRecord(revision.Properties.ServiceConfig)) {
    throw new Error('Synthesized template has no web function revision');
  }
  return revision.Properties.ServiceConfig.TimeoutSeconds;
};

type CustomOriginTimeout = {
  readTimeout: unknown;
  usesOriginAccessControl: boolean;
};

const customOriginTimeouts = (
  resources: Record<string, Record<string, unknown>>,
): CustomOriginTimeout[] => {
  const timeouts: CustomOriginTimeout[] = [];

  for (const resource of Object.values(resources)) {
    if (resource.Type !== 'AWS::CloudFront::Distribution' || !isRecord(resource.Properties)) {
      continue;
    }
    const distributionConfig = resource.Properties.DistributionConfig;
    if (!isRecord(distributionConfig) || !Array.isArray(distributionConfig.Origins)) {
      continue;
    }

    for (const origin of distributionConfig.Origins) {
      if (!isRecord(origin) || !isRecord(origin.CustomOriginConfig)) continue;
      timeouts.push({
        readTimeout: origin.CustomOriginConfig.OriginReadTimeout,
        usesOriginAccessControl: origin.OriginAccessControlId !== undefined,
      });
    }
  }

  return timeouts;
};

describe('admin web function cost cap and code bucket', () => {
  it('caps ephemeral and permanent endpoints the way reserved concurrency is split', () => {
    expect(webFunctionMaxEnvironmentsForStage('feature-checkout')).toBe(5);
    expect(webFunctionMaxEnvironmentsForStage('dev')).toBe(5);
    expect(webFunctionMaxEnvironmentsForStage('main')).toBe(100);
    expect(webFunctionMaxEnvironmentsForStage('prod')).toBe(100);
    expect(webFunctionRateLimitForStage('feature-main')).toBe(100);
    expect(webFunctionRateLimitForStage('test')).toBe(2_000);

    const feature = endpointProperties(resourcesOf(synthesizeWorkloadStack('feature-checkout')));
    const main = endpointProperties(resourcesOf(synthesizeWorkloadStack('main')));

    expect(feature.ScalingConfig).toEqual({ MaxEnvironments: 5 });
    expect(feature.ThrottleConfig).toEqual({ RateLimit: 100 });
    expect(main.ScalingConfig).toEqual({ MaxEnvironments: 100 });
    expect(main.ThrottleConfig).toEqual({ RateLimit: 2_000 });
  }, 180_000);

  it('expires noncurrent code versions and aborts incomplete uploads without expiring current objects', () => {
    const resources = resourcesOf(synthesizeWorkloadStack('feature-checkout'));
    const codeBuckets = Object.values(resources).filter((resource) => {
      if (resource.Type !== 'AWS::S3::Bucket' || !isRecord(resource.Properties)) return false;
      return resource.Properties.LifecycleConfiguration !== undefined;
    });

    expect(codeBuckets).toHaveLength(1);
    const bucket = codeBuckets[0];
    if (!bucket || !isRecord(bucket.Properties)) {
      throw new Error('Code bucket is missing properties');
    }

    const lifecycle = bucket.Properties.LifecycleConfiguration;
    if (!isRecord(lifecycle) || !Array.isArray(lifecycle.Rules)) {
      throw new Error('Code bucket is missing lifecycle rules');
    }

    expect(lifecycle.Rules).toEqual([
      {
        AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
        NoncurrentVersionExpiration: { NoncurrentDays: 30 },
        Status: 'Enabled',
      },
    ]);
  }, 180_000);
});

describe('admin server grants and stack outputs', () => {
  it('limits admin to Aurora and keeps the public webapp grants', () => {
    const resources = resourcesOf(synthesizeWorkloadStack('feature-checkout'));
    const adminActions = actionsForRole(resources, webFunctionRoleId(resources));
    const publicActions = actionsForRole(
      resources,
      roleIdFromCompute(publicWebappFunction(resources), 'public webapp'),
    );

    expect(adminActions).toEqual(
      expect.arrayContaining([
        'rds-data:ExecuteStatement',
        'rds-data:BatchExecuteStatement',
        'secretsmanager:GetSecretValue',
        'kms:Decrypt',
      ]),
    );
    expect(hasActionPrefix(adminActions, 'dynamodb:')).toBe(false);
    expect(hasActionPrefix(adminActions, 'bedrock:')).toBe(false);
    expect(hasActionPrefix(adminActions, 'cloudwatch:')).toBe(false);

    expect(publicActions).toEqual(
      expect.arrayContaining([
        'rds-data:ExecuteStatement',
        'bedrock:InvokeModel',
        'bedrock:InvokeModelWithResponseStream',
        'cloudwatch:GetMetricStatistics',
        'dynamodb:GetItem',
        'dynamodb:PutItem',
      ]),
    );
  }, 180_000);

  it('gives the admin function the auth secret ARN and a viewer-host function', () => {
    const resources = resourcesOf(synthesizeWorkloadStack('feature-checkout'));
    const revision = Object.values(resources).find(
      (resource) => resource.Type === 'AWS::Lambda::WebFunctionRevision',
    );
    if (
      !revision ||
      !isRecord(revision.Properties) ||
      !isRecord(revision.Properties.ServiceConfig)
    ) {
      throw new Error('Synthesized template has no web function revision');
    }
    const variables = revision.Properties.ServiceConfig.EnvironmentVariables;
    if (!isRecord(variables)) {
      throw new Error('Admin web function is missing environment variables');
    }
    const variablesJson = JSON.stringify(variables);
    expect(variablesJson).not.toContain('SecretString');
    expect(variablesJson).not.toContain('replace-me');
    expect(variablesJson).not.toContain('resolve:secretsmanager');
    for (const key of ADMIN_AUTH_SECRET_KEYS) {
      expect(variables).not.toHaveProperty(key);
    }
    expect(variables).toHaveProperty(ADMIN_AUTH_SECRET_ARN_ENV);
    expect(variables).not.toHaveProperty('BETTER_AUTH_URL');

    const authSecretIds = Object.entries(resources)
      .filter(([, resource]) => resource.Type === 'AWS::SecretsManager::Secret')
      .map(([logicalId]) => logicalId);
    expect(authSecretIds).toHaveLength(1);
    const authSecretId = authSecretIds[0];
    if (!authSecretId) {
      throw new Error('Synthesized template has no admin auth secret');
    }
    const readsAuthSecret = statementsForRole(resources, webFunctionRoleId(resources)).some(
      (statement) => {
        const serialized = JSON.stringify(statement);
        const action = statement.Action;
        const readsValue =
          action === 'secretsmanager:GetSecretValue' ||
          (Array.isArray(action) && action.includes('secretsmanager:GetSecretValue'));
        return readsValue && serialized.includes(authSecretId);
      },
    );
    expect(readsAuthSecret).toBe(true);

    const prodAuth = new AdminAuth(new Stack(new App(), 'ProdAuth'), 'AdminAuth', {
      appStage: 'prod',
    });
    expect(prodAuth.environment.BETTER_AUTH_URL).toBe(PRODUCTION_ADMIN_AUTH_BASE_URL);
    expect(prodAuth.environment).toHaveProperty(ADMIN_AUTH_SECRET_ARN_ENV);
    expect(prodAuth.environment).not.toHaveProperty('BETTER_AUTH_SECRET');
    const branchAuth = new AdminAuth(new Stack(new App(), 'BranchAuth'), 'AdminAuth', {
      appStage: 'feature-checkout',
    });
    expect(Object.keys(branchAuth.environment)).toEqual([ADMIN_AUTH_SECRET_ARN_ENV]);

    const publicVariables = publicWebappFunction(resources).Properties;
    if (
      !isRecord(publicVariables) ||
      !isRecord(publicVariables.Environment) ||
      !isRecord(publicVariables.Environment.Variables)
    ) {
      throw new Error('Public webapp function is missing environment variables');
    }
    expect(publicVariables.Environment.Variables).not.toHaveProperty('BETTER_AUTH_SECRET');
    expect(publicVariables.Environment.Variables).not.toHaveProperty(ADMIN_AUTH_SECRET_ARN_ENV);

    const functions = Object.values(resources).filter(
      (resource) => resource.Type === 'AWS::CloudFront::Function',
    );
    expect(functions).toHaveLength(1);
    const secrets = Object.values(resources).filter(
      (resource) => resource.Type === 'AWS::SecretsManager::Secret',
    );
    expect(secrets).toHaveLength(1);
  }, 180_000);

  it('publishes the admin distribution and web function endpoint', () => {
    const template = synthesizeWorkloadStack('feature-checkout');
    if (!isRecord(template) || !isRecord(template.Outputs)) {
      throw new Error('Synthesized template has no Outputs');
    }

    expect(Object.keys(template.Outputs)).toEqual(
      expect.arrayContaining([
        'WebappAdminDistributionDomain',
        'WebappAdminDistributionUrl',
        'WebappAdminWebFunctionEndpointDomain',
        'WebappAdminWebFunctionEndpointUrl',
      ]),
    );

    const logicalIds = Object.keys(resourcesOf(template));
    expect(logicalIds.some((id) => id.includes('WebappDistributionApiGw'))).toBe(true);
    expect(logicalIds.some((id) => id.includes('WebappAssetsDeploymentApiGw'))).toBe(true);
  }, 180_000);
});

describe('admin request timeouts', () => {
  it('caps the admin web function and its CloudFront origin at 60 seconds', () => {
    const resources = resourcesOf(synthesizeWorkloadStack('feature-checkout'));
    const publicFunction = publicWebappFunction(resources);
    if (!isRecord(publicFunction.Properties)) {
      throw new Error('Public webapp function is missing Properties');
    }

    expect(webFunctionTimeoutSeconds(resources)).toBe(60);

    const origins = customOriginTimeouts(resources);
    const adminOrigins = origins.filter((origin) => origin.usesOriginAccessControl);
    const publicOrigins = origins.filter((origin) => !origin.usesOriginAccessControl);

    expect(adminOrigins).toEqual([{ readTimeout: 60, usesOriginAccessControl: true }]);
    expect(publicOrigins.every((origin) => origin.readTimeout === undefined)).toBe(true);
    expect(publicFunction.Properties.Timeout).toBe(120);
  }, 180_000);
});
