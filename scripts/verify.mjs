// Run after a build. The checks are independent and only read dist, so they run together.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const vitest = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const tsc = require.resolve('typescript/bin/tsc');
const projects = ['packages/shared', 'packages/sdk', 'packages/normalizer', 'packages/codegen', 'apps/api', 'apps/demo-shop'];
const checks = [
  ['unit and integration tests', [[vitest, 'run']]],
  ['typecheck', projects.map(project => [tsc, '-p', project, '--noEmit'])],
  ['recorder flow', [['scripts/e2e.mjs', 'recorder']]],
  ['bug scenarios', [['scripts/e2e.mjs', 'bugs']]],
  ['browser flow with sign-in', [['scripts/e2e-auth.mjs']]]
];

function run(args, output) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {windowsHide:true, stdio:['ignore', 'pipe', 'pipe']});
    child.stdout.on('data', chunk => output.push(chunk));
    child.stderr.on('data', chunk => output.push(chunk));
    child.once('error', reject);
    child.once('close', resolve);
  });
}

const results = await Promise.all(checks.map(async ([name, commands]) => {
  const started = performance.now();
  const output = [];
  let code = 0;
  for (const args of commands) code ||= (await run(args, output)) ?? 1;
  console.log(`\n=== ${name}: ${code ? 'FAILED' : 'passed'} in ${((performance.now() - started) / 1000).toFixed(1)}s`);
  process.stdout.write(Buffer.concat(output));
  return code;
}));
process.exitCode = results.some(Boolean) ? 1 : 0;
