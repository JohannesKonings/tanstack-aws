// The package build emits Nitro's node server at .output/server/index.mjs.
// Lambda Web Functions start index.js, so this copies the shim in front of that build.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = path.join(packageRoot, '.output/server');
const nitroServer = path.join(serverDir, 'index.mjs');

if (!existsSync(nitroServer)) {
  console.error('webapp-admin serve needs this package build first: vp build apps/webapp-admin');
  process.exit(1);
}

mkdirSync(serverDir, { recursive: true });
cpSync(path.join(packageRoot, 'lambda-web-entry.js'), path.join(serverDir, 'index.js'));
cpSync(
  path.join(packageRoot, 'lambda-web-endpoint.js'),
  path.join(serverDir, 'lambda-web-endpoint.js'),
);
writeFileSync(path.join(serverDir, 'package.json'), '{"private":true,"type":"module"}\n');
