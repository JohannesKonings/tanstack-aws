/**
 * Webapp admin request budget, in seconds.
 *
 * The Lambda web function timeout and the CloudFront origin read timeout both
 * use this value. The public webapp keeps `TIMEOUT_IN_SECONDS` (120) for SSE.
 * CloudFront origin read timeouts above 60 seconds need a quota increase.
 */
export const ADMIN_REQUEST_TIMEOUT_SECONDS = 60;
