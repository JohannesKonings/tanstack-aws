import { resolveStageLifecycle } from '../../../lib/stage-name.ts';

/**
 * Reserved concurrency for every Lambda on an ephemeral workload stack.
 *
 * `resolveStageLifecycle` treats `main` and `prod` as permanent. Every other
 * stage, including the `dev` fallback and branch names such as `feature-main`,
 * is ephemeral. us-east-2 has 1,000 concurrent executions and must leave at
 * least 100 unreserved, so ephemeral stacks use this smaller reservation.
 * Permanent stages keep their current values.
 */
export const EPHEMERAL_RESERVED_CONCURRENT_EXECUTIONS = 5;

/** Webapp and webapp-admin server reservation on permanent stages (`main`, `prod`). */
export const WEBAPP_SERVER_RESERVED_CONCURRENT_EXECUTIONS = 100;

/** Stream-to-events processor reservation on permanent stages (`main`, `prod`). */
export const STREAM_TO_EVENTS_PROCESSOR_RESERVED_CONCURRENT_EXECUTIONS = 10;

export const reservedConcurrentExecutionsForStage = (
  appStage: string,
  permanentReservedConcurrentExecutions: number,
): number =>
  resolveStageLifecycle(appStage) === 'ephemeral'
    ? EPHEMERAL_RESERVED_CONCURRENT_EXECUTIONS
    : permanentReservedConcurrentExecutions;
