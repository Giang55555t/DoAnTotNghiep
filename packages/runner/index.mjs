import { checkTransaction, verifyChecks } from './business.mjs';
import { resolveParams } from './params.mjs';
import { demoTarget } from './targets.mjs';
export { InvalidParams } from './params.mjs';
export { demoTarget, parseTargets, remoteTarget } from './targets.mjs';
import { access } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { classifyRunOutcome, normalizeErrorMessage, normalizeErrorUrl } from '@bug-repro/shared';

function locate(page, {strategy, value, roleName}) {
  switch (strategy) {
    case 'testid': return page.getByTestId(value);
    case 'role': return page.getByRole(value, {name: roleName, exact: true});
    case 'label': return page.getByLabel(value, {exact: true});
    case 'id': return page.locator('[id=' + JSON.stringify(value) + ']');
    case 'css': return page.locator('css=' + value);
    default: throw Error('Unknown locator');
  }
}

// A click that no longer sends the failing request proves nothing about the fix.
function uncalledEndpoint(signatures, calls) {
  return signatures.some(({kind, httpMethod, urlPattern}) => kind === 'network_error' && !calls.some(call =>
    (!httpMethod || call.method === httpMethod) &&
    (urlPattern.endsWith('/*') ? call.path.startsWith(urlPattern.slice(0, -1)) : call.path === urlPattern)));
}

// Replay only structured steps. Uploaded or edited source code is never executed.
export async function replay(ir, mode, destination = 'http://127.0.0.1:3000', params = {}, {primary} = {}) {
  const target = typeof destination === 'string' ? demoTarget(destination) : destination;
  const origin = target.recordedOrigin;
  const observedErrors = [];
  const input = { mode, signatures: ir.errorSignatures, observedErrors, ...(primary && {primary}) };
  const calls = [];
  const steps = [];
  const result = () => {
    const outcome = classifyRunOutcome(input);
    if (outcome.regressionStatus !== 'fixed') return outcome;
    const skipped = steps.filter(step => step.skipped).length;
    if (skipped) {
      return {...outcome, regressionStatus:'inconclusive', summary:'Đã bỏ qua ' + skipped + ' thao tác chưa hỗ trợ, chưa thể kết luận đã sửa.'};
    }
    if (!uncalledEndpoint(primary ? [primary] : ir.errorSignatures, calls)) return outcome;
    return {...outcome, regressionStatus:'inconclusive', summary:'Yêu cầu từng gây lỗi không được gửi lại, chưa thể kết luận đã sửa.'};
  };
  const allowed = url => {
    try {
      const u = new URL(url, origin);
      return !u.username && !u.password && u.origin === origin && target.allowsPath(u.pathname);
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
  const environment = await target.open(mode);
  const {base, store, storageState} = environment;
  const origins = new Set([base, ...target.extraOrigins]);
  const local = url => {
    const u = new URL(url, origin);
    return base + u.pathname + u.search + u.hash;
  };
  let browser, timer, diverted, stepNumber = 0;
  try {
    if (storageState) {
      try { await access(storageState); } catch { diverted = 'Không đọc được tệp trạng thái đăng nhập'; throw Error(); }
    }
    browser = await chromium.launch({timeout: 15000});
    const context = await browser.newContext({
      serviceWorkers: 'block', acceptDownloads: false, ...(ir.viewport && {viewport: ir.viewport}), ...(storageState && {storageState})
    });
    const abort = () => void context.close().catch(() => {});
    timer = setTimeout(abort, target.timeoutMs);
    const blocked = new WeakSet();
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (origins.has(url.origin)) {
        if (store && req.method() === 'POST' && ['/api/coupon', '/api/checkout'].includes(url.pathname)) {
          const value = url.pathname === '/api/coupon' ? req.postDataJSON()?.code : undefined;
          transactions.set(req, {
            path:url.pathname, step:stepNumber, cart:store.getCartSummary(),
            orderCount:store.getStateSummary().orderCount,
            code:typeof value === 'string' ? value.trim().toUpperCase() : undefined
          });
        }
        return route.continue();
      }
      blocked.add(req);
      // Missing decoration does not change behaviour. Anything else makes the run inconclusive.
      if (store || !['image', 'font', 'media', 'stylesheet', 'ping'].includes(req.resourceType())) {
        input.blockedByAllowlist = true;
      }
      return route.abort();
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    page.setDefaultNavigationTimeout(15000);
    await page.exposeFunction('reportObserved', error => observedErrors.push(error));
    await page.addInitScript(businessErrorEvent => {
      window.addEventListener(businessErrorEvent, e => window.reportObserved({
        kind: 'business_error', message: String(e.detail), url: location.href
      }));
      window.addEventListener('error', e => window.reportObserved({
        kind: 'js_error', message: e.message || 'Script error', url: location.href
      }));
      window.addEventListener('unhandledrejection', e => window.reportObserved({
        kind: 'unhandled_rejection', message: String(e.reason?.message ?? e.reason), url: location.href
      }));
      const timedOut = (httpMethod, url) => window.reportObserved({
        kind: 'network_error', httpMethod: httpMethod.toUpperCase(), url: new URL(url, document.baseURI).href, message: 'Network error'
      });
      const {fetch} = window;
      window.fetch = async (input, init) => {
        try { return await fetch.call(window, input, init); } catch (error) {
          const request = input instanceof Request ? input : undefined;
          if (error?.name === 'TimeoutError') timedOut(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input));
          throw error;
        }
      };
      const {open} = XMLHttpRequest.prototype;
      XMLHttpRequest.prototype.open = function (method, url) {
        Reflect.apply(open, this, arguments);
        this.addEventListener('timeout', () => timedOut(method, String(url)), {once: true});
      };
    }, target.businessErrorEvent);
    const requests = new Set();
    page.on('request', r => {
      requests.add(r);
      // Playwright does not route redirect hops, so stop as soon as one leaves the allowlist.
      if (r.redirectedFrom() && !origins.has(new URL(r.url()).origin)) {
        input.blockedByAllowlist = true;
        abort();
      }
    });
    page.on('requestfinished', r => requests.delete(r));
    page.on('requestfailed', r => {
      requests.delete(r);
      // Navigation and deliberate cancellation are not failures. Timeouts look the same here, so the page reports those.
      if (!blocked.has(r) && r.failure()?.errorText !== 'net::ERR_ABORTED' && ['xhr','fetch'].includes(r.resourceType())) observedErrors.push({
        kind:'network_error', url:r.url(), httpMethod:r.method(), message:'Network error'
      });
    });
    page.on('response', response => {
      calls.push({method:response.request().method(), path:normalizeErrorUrl(response.url())});
      const transaction = transactions.get(response.request());
      if (transaction) {
        transactions.delete(response.request());
        const count = store.getStateSummary().orderCount;
        inspections.push(response.json().catch(() => null).then(body =>
          checkTransaction(transaction, response.status(), body, count)));
      }
      if (response.status() >= 400 && ['xhr','fetch','document'].includes(response.request().resourceType())) {
        observedErrors.push({
          kind: 'network_error', url: response.url(), httpMethod: response.request().method(),
          httpStatus: response.status(), message: response.statusText()
        });
      }
    });
    // Long polling must not hold a step open forever.
    const settle = async () => {
      const until = Date.now() + 4000;
      while (requests.size && Date.now() < until) await page.waitForTimeout(25);
    };
    const visit = async url => {
      await page.goto(local(url), {waitUntil: target.waitUntil});
      await settle();
    };
    await visit(ir.startUrl);
    // Usually a sign-in page. Report it only if a later step fails.
    const arrived = new URL(page.url()).pathname;
    if (arrived !== new URL(ir.startUrl, origin).pathname) diverted = 'Trang bắt đầu chuyển sang trang khác, có thể cần đăng nhập';
    for (const step of ir.steps) {
      stepNumber = step.order;
      const start = performance.now();
      const entry = {order: step.order, type: step.type, completed: false};
      steps.push(entry);
      if (step.type === 'unsupported') {
        entry.skipped = true;
        continue;
      }
      try {
        if (step.type === 'navigate') {
          if (step.notes.includes('resume') || page.url() !== local(step.url)) await visit(step.url);
        } else if (step.type === 'press') {
          await (step.locator ? locate(page, step.locator) : page.keyboard).press(step.value);
          await settle();
        } else {
          const el = locate(page, step.locator);
          const value = step.paramKey ? values.get(step.paramKey) : step.value;
          switch (step.type) {
            case 'click': await el.click(); break;
            case 'fill': await el.fill(value); break;
            case 'select': await el.selectOption(value); break;
            case 'check': await el.setChecked(step.value); break;
            default: throw Error('Unsupported action');
          }
          await settle();
        }
        entry.completed = true;
      } finally {
        entry.durationMs = Math.round(performance.now() - start);
      }
    }
    await page.waitForTimeout(300);
  } catch {
    input.executionError = (diverted ? diverted + '. ' : '') + (stepNumber ? 'Không hoàn thành bước ' + stepNumber : 'Không mở được trang bắt đầu trong Chromium');
  } finally {
    clearTimeout(timer);
    await browser?.close();
    environment.close();
  }
  for (const entries of await Promise.all(inspections)) checks.push(...entries);
  for (const pending of transactions.values()) checks.push(...checkTransaction(pending, 0, null, null));
  if (store) verifyChecks(input, checks);
  // Keep enough to explain the failure, without test parameters, query strings or browser traces.
  const secrets = [...values.values()].sort((a, b) => b.length - a.length);
  const scrub = text => normalizeErrorMessage(secrets.reduce((result, secret) =>
    result.replaceAll(secret, '[PARAM]').replaceAll(encodeURIComponent(secret), '[PARAM]'), text)).slice(0, 300);
  const errors = observedErrors.slice(0, 100).map(({kind, httpStatus, httpMethod, url, message}) => ({
    kind, httpStatus, message: scrub(kind === 'network_error' ? httpMethod + ' ' + normalizeErrorUrl(url) : message)
  }));
  return {...result(), evidence:{steps, errors, checks}};
}
