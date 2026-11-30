import { resolveStageLifecycle } from '../../../lib/stage-name.ts';

/**
 * Reserved concurrency for every Lambda on an ephemeral workload stack.
 *
 * Lifecycle comes from `STAGE_CONFIG`. `main`, `test`, and `prod` are
 * permanent. Every other stage, including the `dev` fallback and branch names
 * such as `feature-main`, is ephemeral. us-east-2 has 1,000 concurrent
 * executions and must leave at least 100 unreserved, so ephemeral stacks use
 * this smaller reservation. Permanent stages keep their current values.
 */
export const EPHEMERAL_RESERVED_CONCURRENT_EXECUTIONS = 5;

/** Webapp and webapp-admin server reservation on permanent stages. */
export const WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS = 100;

/** Stream-to-events processor reservation on permanent stages. */
export const STREAM_TO_EVENTS_PROCESSOR_RESERVED_CONCURRENT_EXECUTIONS = 10;

export const reservedConcurrentExecutionsForStage = (
  appStage: string,
  permanentReservedConcurrentExecutions: number,
): number =>
  resolveStageLifecycle(appStage) === 'ephemeral'
    ? EPHEMERAL_RESERVED_CONCURRENT_EXECUTIONS
    : permanentReservedConcurrentExecutions;

/**
 * Smallest positive WebFunction `rateLimit`. The service rejects the ephemeral
 * concurrency value 5. Accepted rates are 0, 100–1000 by 100, and 2000–10000 by 1000.
 */
export const EPHEMERAL_WEB_FUNCTION_RATE_LIMIT = 100;

/**
 * Permanent admin endpoint rate cap. Twenty times the ephemeral cap, the same
 * ratio as reserved concurrency 5 → 100.
 */
export const PERMANENT_WEB_FUNCTION_RATE_LIMIT = 2_000;

const WEB_FUNCTION_MIN_ENVIRONMENTS = 2;

/** Endpoint environment cap. Matches the event function's reserved concurrency, and is at least 2. */
export const webFunctionMaxEnvironmentsForStage = (appStage: string): number => {
  const maxEnvironments = reservedConcurrentExecutionsForStage(
    appStage,
    WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS,
  );
  if (maxEnvironments < WEB_FUNCTION_MIN_ENVIRONMENTS) {
    throw new Error(
      `WebFunction maxEnvironments must be at least ${WEB_FUNCTION_MIN_ENVIRONMENTS.toString()}, received ${maxEnvironments.toString()}`,
    );
  }
  return maxEnvironments;
};

/** Endpoint request-rate cap. Ephemeral stages use the smallest positive rate the service accepts. */
export const webFunctionRateLimitForStage = (appStage: string): number =>
  resolveStageLifecycle(appStage) === 'ephemeral'
    ? EPHEMERAL_WEB_FUNCTION_RATE_LIMIT
    : PERMANENT_WEB_FUNCTION_RATE_LIMIT;
