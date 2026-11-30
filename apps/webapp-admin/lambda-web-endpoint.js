/** Host and port the Nitro node server should listen on. */
export function listenAddressFromLambdaEndpoint(endpoint) {
  let url;
  try {
    // `tcp:` keeps the port (including 80). `http:` would drop the default port.
    url = new URL(`tcp://${endpoint}`);
  } catch {
    throw new Error(`AWS_LAMBDA_HTTP_ENDPOINT must be a host:port address, received: ${endpoint}`);
  }

  const port = Number(url.port);
  // WHATWG hostname keeps the brackets around an IPv6 address. Node and Nitro
  // listen on the address without them.
  const host = stripIpv6Brackets(url.hostname);
  const invalid =
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    host === '' ||
    url.port === '' ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535;

  if (invalid) {
    throw new Error(`AWS_LAMBDA_HTTP_ENDPOINT must be a host:port address, received: ${endpoint}`);
  }

  return { host, port: String(port) };
}

function stripIpv6Brackets(hostname) {
  if (hostname.startsWith('[') && hostname.endsWith(']') && hostname.length > 2) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

/** Point Nitro's node server at the Lambda Web Function listen address. */
export function applyLambdaWebEndpoint(endpoint) {
  if (!endpoint) return;

  const { host, port } = listenAddressFromLambdaEndpoint(endpoint);
  process.env.HOST = host;
  process.env.HOSTNAME = host;
  process.env.PORT = port;
  // Nitro's node server reads these before HOST and PORT.
  process.env.NITRO_HOST = host;
  process.env.NITRO_PORT = port;
}
