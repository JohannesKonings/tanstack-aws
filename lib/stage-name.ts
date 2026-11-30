export type StageLifecycle = 'ephemeral' | 'permanent';

export type StageSettings = {
  readonly lifecycle: StageLifecycle;
};

/**
 * Known stages. A stage is which environment: it names the stack, the domain
 * prefix, and the account data. Lifecycle is permanent or ephemeral, and it
 * is set here rather than inferred from the stage name.
 *
 * Branch-derived stages are absent and default to ephemeral. `dev` is the
 * fallback name when no branch and no `APP_STAGE` is set. No workflow deploys
 * a permanent `dev` stack, so it stays a branch-like ephemeral stage.
 *
 * `test` is permanent. No deploy workflow publishes it yet.
 */
export const STAGE_CONFIG = {
  prod: { lifecycle: 'permanent' },
  main: { lifecycle: 'permanent' },
  test: { lifecycle: 'permanent' },
} as const satisfies Record<string, StageSettings>;

export type KnownStageName = keyof typeof STAGE_CONFIG;

/** Public production site. The sitemap and the apex domain belong to this stage. */
export const PRODUCTION_STAGE = 'prod' satisfies KnownStageName;

/**
 * Stages whose CloudFront distributions are on the Free pricing plan and keep
 * the console-managed WebACL. This is the stage, not the lifecycle: `test` is
 * permanent and is not on that plan.
 */
export const CLOUDFRONT_FREE_PLAN_STAGES = [
  'main',
  'prod',
] as const satisfies readonly KnownStageName[];

const DEFAULT_FALLBACK_STAGE = 'dev';
const DEFAULT_MAX_STAGE_LENGTH = 40;
const DEFAULT_EPHEMERAL_PREFIX = 'feature';

const sanitizeStage = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

const ensureStartsWithLetter = (value: string): string =>
  /^[a-z]/.test(value) ? value : `s-${value}`;

const shorten = (value: string, maxLength: number): string =>
  ensureStartsWithLetter(value).slice(0, Math.max(1, maxLength));

export const resolveStageLifecycle = (stageName: string): StageLifecycle => {
  for (const [name, settings] of Object.entries(STAGE_CONFIG)) {
    if (name === stageName) {
      return settings.lifecycle;
    }
  }
  return 'ephemeral';
};

export const isPermanentStageName = (stageName: string): boolean =>
  resolveStageLifecycle(stageName) === 'permanent';

export const usesCloudFrontFreePlan = (stageName: string): boolean =>
  CLOUDFRONT_FREE_PLAN_STAGES.some((stage) => stage === stageName);

type ResolveStageNameOptions = {
  fallbackStage?: string;
  lifecycle?: StageLifecycle;
  maxLength?: number;
  ephemeralPrefix?: string;
};

export const resolveStageName = (
  rawStageName: string | undefined,
  options: ResolveStageNameOptions = {},
): string => {
  const fallbackStage = options.fallbackStage ?? DEFAULT_FALLBACK_STAGE;
  const lifecycle = options.lifecycle ?? 'permanent';
  const maxLength = options.maxLength ?? DEFAULT_MAX_STAGE_LENGTH;
  const ephemeralPrefix = options.ephemeralPrefix ?? DEFAULT_EPHEMERAL_PREFIX;

  const sanitizedFallbackStage = sanitizeStage(fallbackStage) || DEFAULT_FALLBACK_STAGE;
  const baseStage = sanitizeStage(rawStageName ?? '') || sanitizedFallbackStage;

  const needsEphemeralPrefix = lifecycle === 'ephemeral' && isPermanentStageName(baseStage);
  const prefixedStage = needsEphemeralPrefix
    ? `${sanitizeStage(ephemeralPrefix)}-${baseStage}`
    : baseStage;

  return shorten(prefixedStage, maxLength);
};
