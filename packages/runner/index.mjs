import { checkTransaction, verifyChecks } from './business.mjs';
import { resolveParams } from './params.mjs';
export { InvalidParams } from './params.mjs';
import { once } from 'node:events';
import { chromium } from '@playwright/test';
import { classifyRunOutcome } from '@bug-repro/shared';
import { createDemoShopServer } from '../../apps/demo-shop/dist/app.js';

function target(page, {strategy, value, roleName}) {
  switch (strategy) {
    case 'testid': return page.getByTestId(value);
    case 'role': return page.getByRole(value, {name: roleName, exact: true});
    case 'label': return page.getByLabel(value, {exact: true});
    case 'id': return page.locator('[id=' + JSON.stringify(value) + ']');
    case 'css': return page.locator('css=' + value);
    default: throw Error('Unknown locator');
  }
}

// Replay only structured steps against a fresh in-memory Demo Shop.
export async function replay(ir, mode, origin = 'http://127.0.0.1:3000', params = {}) {
  const observedErrors = [];
  const input = { mode, signatures: ir.errorSignatures, observedErrors };
  const result = () => classifyRunOutcome(input);
  const allowed = url => {
    try {
      const u = new URL(url, origin);
      return !u.username && !u.password && u.origin === origin &&
        ['/', '/products', '/cart', '/checkout', '/login'].includes(u.pathname);
    } catch { return false; }
  };
  if (!allowed(ir.startUrl) || ir.steps.some(step => !allowed(step.url))) {
    return classifyRunOutcome({...input, blockedByAllowlist: true});
  }
  const {values, missingParams, runnable} = resolveParams(ir, params);
  if (missingParams.length) return classifyRunOutcome({...input, missingParams});
  if (!ir.steps.length || ir.steps.length > 150 || !runnable) {
    return {...classifyRunOutcome({...input, signatures: []}), summary: 'Cần 1–150 bước hợp lệ để chạy lại.'};
  }
  const checks = [];
  const transactions = new Map();
  const inspections = [];
  const {server, store} = createDemoShopServer(mode === 'regression' ? 'fixed' : 'buggy');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const local = url => {
    const u = new URL(url, origin);
    return base + u.pathname + u.search + u.hash;
  };
  const steps = [];
  let browser, timer, stepNumber = 0;
  try {
    browser = await chromium.launch({timeout: 15000});
    const context = await browser.newContext({serviceWorkers: 'block', acceptDownloads: false});
    timer = setTimeout(() => void context.close().catch(() => {}), 30000);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) {
        const req = route.request();
        if (req.method() === 'POST' && ['/api/coupon', '/api/checkout'].includes(url.pathname)) {
          const value = url.pathname === '/api/coupon' ? req.postDataJSON()?.code : undefined;
          transactions.set(req, {
            path:url.pathname, step:stepNumber, cart:store.getCartSummary(),
            orderCount:store.getStateSummary().orderCount,
            code:typeof value === 'string' ? value.trim().toUpperCase() : undefined
          });
        }
        return route.continue();
      }
      input.blockedByAllowlist = true;
      return route.abort();
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    await page.exposeFunction('reportObserved', error => observedErrors.push(error));
    await page.addInitScript(() => {
      window.addEventListener('demo-business-error', e => window.reportObserved({
        kind: 'business_error', message: e.detail, url: location.href
      }));
      window.addEventListener('error', e => window.reportObserved({
        kind: 'js_error', message: e.message || 'Script error', url: location.href
      }));
      window.addEventListener('unhandledrejection', e => window.reportObserved({
        kind: 'unhandled_rejection', message: String(e.reason?.message ?? e.reason), url: location.href
      }));
    });
    const requests = new Set();
    page.on('request', r => requests.add(r));
    page.on('requestfinished', r => requests.delete(r));
    page.on('requestfailed', r => {
      requests.delete(r);
      if (['xhr','fetch'].includes(r.resourceType())) observedErrors.push({
        kind:'network_error', url:r.url(), httpMethod:r.method(), message:'Network error'
      });
    });
    page.on('response', response => {
      const transaction = transactions.get(response.request());
      if (transaction) {
        transactions.delete(response.request());
        const count = store.getStateSummary().orderCount;
        inspections.push(response.json().catch(() => null).then(body =>
          checkTransaction(transaction, response.status(), body, count)));
      }
      if (response.status() >= 400) observedErrors.push({
        kind: 'network_error', url: response.url(), httpMethod: response.request().method(),
        httpStatus: response.status(), message: response.statusText()
      });
    });
    await page.goto(local(ir.startUrl), {waitUntil: 'networkidle'});
    for (const step of ir.steps) {
      stepNumber = step.order;
      const start = performance.now();
      const entry = {order: step.order, type: step.type, completed: false};
      steps.push(entry);
      try {
        if (step.type === 'navigate') {
          if (step.notes.includes('resume') || page.url() !== local(step.url)) {
            await page.goto(local(step.url), {waitUntil:'networkidle'});
          }
        } else {
          const el = target(page, step.locator);
          const value = step.paramKey ? values.get(step.paramKey) : step.value;
          switch (step.type) {
            case 'click': await el.click(); break;
            case 'fill': await el.fill(value); break;
            case 'select': await el.selectOption(value); break;
            case 'check': await el.setChecked(step.value); break;
            default: throw Error('Unsupported action');
          }
          while (requests.size) await page.waitForTimeout(25);
        }
        entry.completed = true;
      } finally {
        entry.durationMs = Math.round(performance.now() - start);
      }
    }
    await page.waitForTimeout(300);
  } catch {
    input.executionError = stepNumber ? 'Không hoàn thành bước ' + stepNumber : 'Không khởi động được phiên Chromium';
  } finally {
    clearTimeout(timer);
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
  for (const entries of await Promise.all(inspections)) checks.push(...entries);
  for (const pending of transactions.values()) checks.push(...checkTransaction(pending, 0, null, null));
  verifyChecks(input, checks);
  // Do not persist field contents, raw error messages, URLs or browser traces.
  const errors = observedErrors.map(({kind, httpStatus}) => ({kind, httpStatus}));
  return {...result(), evidence:{steps, errors, checks}};
}
