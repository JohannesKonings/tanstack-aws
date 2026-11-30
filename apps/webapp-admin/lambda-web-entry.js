// Delete this file when https://github.com/nitrojs/nitro/pull/4777 ships preset
// `aws-lambda-web`. Nitro will listen on AWS_LAMBDA_HTTP_ENDPOINT itself.
// Switch the webapp-admin Nitro preset to `aws-lambda-web` and drop this shim.

const endpoint = process.env.AWS_LAMBDA_HTTP_ENDPOINT;

if (endpoint) {
  let url;
  try {
    // `tcp:` keeps the port (including 80). `http:` would drop the default port.
    url = new URL(`tcp://${endpoint}`);
  } catch {
    throw new Error(`AWS_LAMBDA_HTTP_ENDPOINT must be a host:port address, received: ${endpoint}`);
  }

  const port = Number(url.port);
  const invalid =
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.hostname === '' ||
    url.port === '' ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535;

  if (invalid) {
    throw new Error(`AWS_LAMBDA_HTTP_ENDPOINT must be a host:port address, received: ${endpoint}`);
  }

  const host = url.hostname;
  process.env.HOST = host;
  process.env.HOSTNAME = host;
  process.env.PORT = String(port);
  // Nitro's node server reads these before HOST and PORT.
  process.env.NITRO_HOST = host;
  process.env.NITRO_PORT = String(port);
}

await import('./index.mjs');
