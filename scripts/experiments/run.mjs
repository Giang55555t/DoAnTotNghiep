import { chromium } from '@playwright/test';
import { normalizeSession } from '@bug-repro/normalizer';
import { generateSpec } from '@bug-repro/codegen';
import { findSensitiveLeaksInSession } from '@bug-repro/shared';
import { start } from '../start.mjs';
import { report } from './report.mjs';
import { scenarios } from './scenarios.mjs';
import { recordBaseline } from './baseline.mjs';
import { compareSteps, evaluate, summarize } from './metrics.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { arch, platform, release } from 'node:os';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const repeats = Number(process.argv[2] ?? 3);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 30) throw Error('Use 1–30 rounds');
const root = process.cwd();
const dir = await mkdtemp(join(root, 'repro-test-'));
const rows = [];
const startedAt = new Date().toISOString();
const output = join(root,'docs','experiments',startedAt.replace(/[:.]/g,'-'));
let app, browser;

async function reset() {
  const response = await fetch(app.shop+'/api/reset', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:'{"mode":"buggy"}'
  });
  if (!response.ok) throw Error('Reset failed');
}

async function capture(scenario, row) {
  const page = await browser.newPage({serviceWorkers:'block'});
  try {
    await page.goto(app.shop+scenario.path);
    await page.locator('#record').click();
    await scenario.act(page);
    await page.locator('#record').click();
    await page.waitForFunction(() => document.querySelector('#sessions').hash.length > 1);
    const id = await page.locator('#sessions').evaluate(a => a.hash.slice(1));
    const session = await (await fetch(app.api+'/api/sessions/'+id)).json();
    const started = performance.now();
    const ir = normalizeSession(session);
    const source = generateSpec(ir, {allowedOrigins:[app.shop], assertions:false});
    row.generateMs = Number((performance.now()-started).toFixed(3));
    row.steps = compareSteps(scenario.expected,ir);
    row.leaks = findSensitiveLeaksInSession(session).length;
    row.recordedSignature = session.errors.some(e=>e.kind === scenario.kind) &&
      (!scenario.status || session.errors.some(e=>e.httpStatus === scenario.status));
    return source;
  } finally { await page.close(); }
}

function compile() {
  const files = rows.map(row=>join(dir,row.key+'.ts'));
  const program = ts.createProgram(files, {noEmit:true,strict:true,skipLibCheck:true,
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext});
  const diagnostics = ts.getPreEmitDiagnostics(program);
  for (const row of rows) {
    const errors = diagnostics.filter(e=> !e.file || e.file.fileName.endsWith('/'+row.key+'.ts'));
    row.compiles = errors.length === 0;
    row.diagnostics = errors.map(e=>e.code);
  }
}

async function runFiles() {
  const cli = require.resolve('@playwright/test/cli');
  const child = spawn(process.execPath,[cli,'test','--workers=1','--reporter=dot'],{
    cwd:dir,stdio:'inherit',windowsHide:true
  });
  const exit = await new Promise((resolve,reject)=>{
    child.once('exit',resolve);
    child.once('error',reject);
  });
  for (const row of rows) {
    for (const mode of ['buggy','fixed']) {
      const text = await readFile(join(dir,row.key+'-'+mode+'.json'),'utf8');
      row[mode] = JSON.parse(text);
    }
  }
  if (exit !== 0 && rows.every(r=>r.buggy.completed && r.fixed.completed)) throw Error('Unexpected Playwright failure');
}

try {
  app = await start({temporary:true,dataDir:dir,databaseUrl:null});
  browser = await chromium.launch();
  const env = {startedAt,repeats,platform:platform(),release:release(),arch:arch(),node:process.version,
    playwright:require('@playwright/test/package.json').version,chromium:browser.version(),typescript:ts.version,
    shop:(await (await fetch(app.shop+'/health')).json()).version,workers:1,viewport:'1280x720',headless:true};
  await writeFile(join(dir,'playwright.config.mjs'),`export default {
    timeout: 15000, retries: 0, use: {actionTimeout:5000, serviceWorkers:'block'},
    projects: [{name:'buggy'}, {name:'fixed'}]
  };`);
  for (let round=1;round<=repeats;round++) {
    for (const scenario of scenarios) {
      const methods = round%2 ? ['recorder','codegen'] : ['codegen','recorder'];
      for (const method of methods) {
        await reset();
        const key = [round,scenario.id,method].join('-');
        const row = {key,round,id:scenario.id,method};
        console.log('Capture',key);
        const source = method === 'recorder' ? await capture(scenario,row)
          : await recordBaseline(browser,app.shop+scenario.path,scenario.act);
        await writeFile(join(dir,key+'.ts'),source);
        // Each spec has its own hooks. The executable source stays unchanged.
        const hook = "import {observe} from '../scripts/experiments/observe.mjs';\nobserve("+JSON.stringify(app.shop)+");\n";
        await writeFile(join(dir,key+'.spec.ts'),hook+source);
        rows.push(row);
      }
    }
  }
  await browser.close();
  browser = null;
  compile();
  await runFiles();
  const summary = Object.fromEntries(['recorder','codegen'].map(method =>
    [method,summarize(rows.filter(r=>r.method === method))]));
  const raw = {env,finishedAt:new Date().toISOString(),summary,rows};
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'raw.json'),JSON.stringify(raw,null,2)+'\n');
  await report(output);
  console.log(output,summary);
  if (rows.some(row=>!row.compiles || row.leaks || row.recordedSignature === false ||
      !evaluate(row.id,'buggy',row.buggy) || !evaluate(row.id,'fixed',row.fixed))) process.exitCode = 1;
} finally {
  await browser?.close();
  app?.close();
  await rm(dir,{force:true,recursive:true,maxRetries:3});
}
