// Delete this file when https://github.com/nitrojs/nitro/pull/4777 ships preset
// `aws-lambda-web`. Nitro will listen on AWS_LAMBDA_HTTP_ENDPOINT itself.
// Switch the webapp-admin Nitro preset to `aws-lambda-web` and drop this shim.

import { applyLambdaWebEndpoint } from './lambda-web-endpoint.js';

applyLambdaWebEndpoint(process.env.AWS_LAMBDA_HTTP_ENDPOINT);

await import('./index.mjs');
