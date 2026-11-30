import {
  resolveStageLifecycle,
  resolveStageName,
  type StageLifecycle,
} from '../../../lib/stage-name.ts';

const DETACHED_HEAD = 'HEAD';

export type WorkloadStackInput = {
  /** `APP_STAGE`. When set, it replaces the git branch. `prod` and `test` are selected only from this value. */
  appStage?: string;
  /** `git rev-parse --abbrev-ref HEAD`. `HEAD` or absent means a detached checkout. */
  branch: string | undefined;
};

export type WorkloadStack = {
  stackName: string;
  stageName: string;
};

const configuredValue = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/**
 * A git branch selects the permanent `main` stage only. Any other branch is
 * ephemeral, including a branch named `prod` or `test`, so a colliding
 * permanent name gets the feature prefix. `APP_STAGE` may name a configured
 * stage directly, and that stage's lifecycle comes from `STAGE_CONFIG`.
 */
const nameResolutionLifecycle = (
  rawStage: string,
  source: 'app-stage' | 'branch',
): StageLifecycle => {
  const sanitized = resolveStageName(rawStage, { lifecycle: 'permanent' });
  if (source === 'branch') {
    return sanitized === 'main' ? 'permanent' : 'ephemeral';
  }
  return resolveStageLifecycle(sanitized);
};

export const resolveWorkloadStack = (input: WorkloadStackInput): WorkloadStack | undefined => {
  const appStage = configuredValue(input.appStage);
  const branch = configuredValue(input.branch);
  const detached = branch === undefined || branch === DETACHED_HEAD;
  const rawStage = appStage ?? (detached ? undefined : branch);
  if (rawStage === undefined) {
    return undefined;
  }

  const stageName = resolveStageName(rawStage, {
    lifecycle: nameResolutionLifecycle(rawStage, appStage === undefined ? 'branch' : 'app-stage'),
  });

  return {
    stackName: `TanstackAwsStack-${stageName}`,
    stageName,
  };
};
