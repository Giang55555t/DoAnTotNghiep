import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createDemoShopServer } from '../apps/demo-shop/dist/app.js';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');

async function run(dir, mode, recorded, specs) {
  // Each mode has its own shop, so both runs can proceed at the same time.
  const {server} = createDemoShopServer(mode);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const shop = 'http://127.0.0.1:' + server.address().port;
  try {
    await mkdir(dir);
    await writeFile(join(dir, 'playwright.config.mjs'),
      `export default {timeout:20000, retries:0, workers:1, outputDir:${JSON.stringify(join(dir, 'results'))}, use:{actionTimeout:5000}};`);
    const reset = `import {test as setup} from '@playwright/test';\nsetup.beforeEach(({request}) => request.post(${JSON.stringify(shop + '/api/reset')}, {data:{mode:${JSON.stringify(mode)}}}));\n`;
    await Promise.all(specs.map((source, i) =>
      writeFile(join(dir, i + '.spec.ts'), reset + source.replaceAll(recorded, shop))));
    const child = spawn(process.execPath, [cli, 'test', '--reporter=json'], {cwd:dir, windowsHide:true, stdio:['ignore', 'pipe', 'inherit']});
    const chunks = [];
    child.stdout.on('data', chunk => chunks.push(chunk));
    await once(child, 'close');
    const report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (report.errors.length) throw Error(report.errors[0].message);
    return report.suites.flatMap(suite => suite.specs).map(spec => ({
      ok: spec.ok, message: spec.tests[0].results[0].error?.message ?? ''
    }));
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

export async function verifyExported(dir, recorded, specs) {
  const [buggy, fixed] = await Promise.all(['buggy', 'fixed'].map(mode => run(join(dir, mode), mode, recorded, specs)));
  // A timeout or missing element is not evidence that the assertion found the bug.
  if (buggy.length !== specs.length || buggy.some(test => test.ok || !test.message.includes('expect('))) {
    throw Error('Exported specs must fail on an assertion while the bug exists: ' + JSON.stringify(buggy));
  }
  if (fixed.length !== specs.length || fixed.some(test => !test.ok)) {
    throw Error('Exported specs must pass on the fixed shop: ' + JSON.stringify(fixed));
  }
}
