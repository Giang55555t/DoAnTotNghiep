import { isTestParameter } from '@bug-repro/shared';
import type { ErrorSignature, IrStep, SelectedLocator, SessionIr } from '@bug-repro/shared';

export interface GenerateOptions {
  allowedOrigins?: readonly string[];
  /** Fail the exported test while the recorded error is still present. Defaults to true. */
  assertions?: boolean;
  /** Send navigation to this test environment instead of the recorded site. BASE_URL overrides it at run time. */
  baseUrl?: string;
  /** Let STORAGE_STATE point to a saved Playwright sign-in state. */
  signedIn?: boolean;
}

function literal(value: unknown) {
  return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function cssId(id: string) {
  return '#' + Array.from(id, (ch, i) => {
    if (/^[a-zA-Z_]$/.test(ch) || (i > 0 && /^[\d-]$/.test(ch))) return ch;
    return '\\' + ch.codePointAt(0)!.toString(16) + ' ';
  }).join('');
}

function locatorCode(locator: SelectedLocator) {
  const value = literal(locator.value);
  switch (locator.strategy) {
    case 'testid': return 'page.getByTestId(' + value + ')';
    case 'label': return 'page.getByLabel(' + value + ', { exact: true })';
    case 'role': return 'page.getByRole(' + value + ', { name: ' + literal(locator.roleName ?? '') + ', exact: true })';
    case 'id': return 'page.locator(' + literal(cssId(locator.value)) + ')';
    case 'css': return 'page.locator(' + value + ')';
  }
}

function actionCode(step: IrStep) {
  if (step.type === 'unsupported' || step.status === 'unsupported') {
    return '// TODO: bước chưa hỗ trợ ' + literal(step.notes);
  }
  if (step.type === 'press' && step.status === 'ready' && typeof step.value === 'string') {
    return 'await ' + (step.locator ? locatorCode(step.locator) : 'page.keyboard') + '.press(' + literal(step.value) + ');';
  }
  if (!step.locator?.unique) return '// TODO: kiểm tra locator ở bước ' + step.order;
  const loc = locatorCode(step.locator);
  if (step.type === 'click') return 'await ' + loc + '.click();';
  if (step.type === 'check' && typeof step.value === 'boolean' && !step.paramKey) {
    return 'await ' + loc + '.setChecked(' + literal(step.value) + ');';
  }
  if (step.type === 'fill' || step.type === 'select') {
    const value = step.paramKey ?? (typeof step.value === 'string' ? literal(step.value) : undefined);
    if (value) return 'await ' + loc + (step.type === 'fill' ? '.fill(' : '.selectOption(') + value + ');';
  }
  return '// TODO: bổ sung giá trị ở bước ' + step.order;
}

function isSpaNavigation(step: IrStep) {
  return step.type === 'navigate' && step.notes.some(n => n === 'pushState' || n === 'replaceState');
}

function regexSource(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Signatures are normalized, so placeholders must match the original dynamic text again.
function messageSource(pattern: string): string | undefined {
  const text = pattern.replace(/^Uncaught (?:\(in promise\) )?/, '').trim();
  if (!text || /^(?:script error\.?|unhandled rejection)$/i.test(text)) return undefined;
  return regexSource(text).replace(/:uuid/g, '[0-9a-f-]{36}').replace(/\\\[REDACTED\\\]/g, '.+');
}

function responseMatcher(signature: ErrorSignature) {
  const path = signature.urlPattern;
  const pathCode = 'new URL(response.url()).pathname';
  const checks = [path.includes(':id')
    ? 'new RegExp(' + literal('^' + path.split(':id').map(regexSource).join('[^/]+') + '$') + ').test(' + pathCode + ')'
    : pathCode + ' === ' + literal(path)];
  if (signature.httpMethod) checks.push('response.request().method() === ' + literal(signature.httpMethod));
  return 'response => ' + checks.join(' && ');
}

interface Assertions {
  setup: string[];
  before: Map<number, string[]>;
  after: Map<number, string[]>;
  end: string[];
}

// Assert only that the recorded failure is gone. Expected business results are
// left as TODOs because they cannot be inferred from a failing session.
function buildAssertions(ir: SessionIr): Assertions {
  const result: Assertions = { setup: [], before: new Map(), after: new Map(), end: [] };
  const pageChecks = new Set<string>();
  const requests = new Set<string>();
  const add = (map: Map<number, string[]>, order: number, line: string) =>
    map.set(order, [...(map.get(order) ?? []), line]);

  for (const signature of ir.errorSignatures) {
    if (signature.kind === 'business_error') {
      result.end.push('// TODO: bổ sung expect cho lỗi nghiệp vụ gốc ' + literal(signature.messagePattern));
      continue;
    }
    if (signature.kind !== 'network_error') {
      const source = messageSource(signature.messagePattern);
      pageChecks.add(source === undefined
        ? 'expect(pageErrors).toEqual([]);'
        : 'expect(pageErrors.filter(message => new RegExp(' + literal(source) + ", 'i').test(message))).toEqual([]);");
      continue;
    }
    const related = ir.steps.findIndex(s => s.order === signature.relatedStepOrder);
    // A client-side route change is caused by the preceding action, so listen before that action.
    let anchor = related;
    while (anchor > 0 && isSpaNavigation(ir.steps[anchor]!)) anchor--;
    const step = ir.steps[anchor];
    const label = [signature.httpMethod, signature.urlPattern].filter(Boolean).join(' ');
    if (!step || (step.type !== 'navigate' && actionCode(step).startsWith('//'))) {
      result.end.push('// TODO: bổ sung expect cho yêu cầu ' + literal(label) + ' vì chưa xác định được bước gây lỗi');
      continue;
    }
    const key = step.order + ' ' + label;
    if (requests.has(key)) continue;
    requests.add(key);
    const name = 'response' + requests.size;
    add(result.before, step.order, 'const ' + name + ' = page.waitForResponse(' + responseMatcher(signature) + ');');
    add(result.after, ir.steps[related]!.order, 'expect((await ' + name + ').status(), ' + literal(label) + ').toBeLessThan(400);');
  }

  if (pageChecks.size) {
    result.setup.push(
      'const pageErrors: string[] = [];',
      "page.on('pageerror', error => pageErrors.push((error.name + ': ' + error.message)" +
        ".replace(/:\\d+:\\d+\\b/g, '').replace(/\\s+/g, ' ')));"
    );
    result.end.unshift(
      '// Chờ lỗi bất đồng bộ trước khi kết luận lỗi gốc không còn.',
      'await page.waitForTimeout(500);', ...pageChecks
    );
  }
  result.end.push('// TODO: bổ sung expect cho kết quả nghiệp vụ mong đợi');
  return result;
}

export function generateSpec(ir: SessionIr, options: GenerateOptions = {}): string {
  if (!ir.steps.length || !ir.startUrl) throw new Error('Missing steps or startUrl');
  const start = new URL(ir.startUrl);
  const allowed = options.allowedOrigins ??
    (['localhost', '127.0.0.1', '[::1]'].includes(start.hostname) ? [start.origin] : []);
  function destination(raw: string) {
    const url = new URL(raw, start);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !allowed.includes(url.origin)) {
      throw new Error('Navigation outside allowed origins');
    }
    return url.href;
  }
  // The recorded site may be in production, so a mapped file must never navigate there by default.
  function address(raw: string) {
    const url = new URL(destination(raw));
    return options.baseUrl ? 'BASE_URL + ' + literal(url.pathname + url.search + url.hash) : literal(url.href);
  }

  const checks = options.assertions === false ? undefined : buildAssertions(ir);
  const imports = checks && (checks.setup.length || checks.after.size) ? 'expect, test' : 'test';
  const lines = ['import { ' + imports + " } from '@playwright/test';", ''];
  const keys = new Set([...ir.requiredParams, ...ir.steps.flatMap(s => s.paramKey ? [s.paramKey] : [])]);
  for (const key of keys) {
    if (!isTestParameter(key)) throw new Error('Unknown test parameter');
    lines.push('// TODO: cung cấp giá trị thử nghiệm', 'const ' + key + ' = process.env.' + key + " ?? '';");
  }
  if (options.baseUrl) {
    lines.push('const BASE_URL = (process.env.BASE_URL ?? ' + literal(new URL(options.baseUrl).origin) + ").replace(/\\/+$/, '');");
  }
  if (keys.size || options.baseUrl) lines.push('');
  const use = [
    ...(ir.viewport ? ['viewport: { width: ' + ir.viewport.width + ', height: ' + ir.viewport.height + ' }'] : []),
    ...(options.signedIn ? ['storageState: process.env.STORAGE_STATE'] : [])
  ];
  if (use.length) lines.push('test.use({ ' + use.join(', ') + ' });', '');
  lines.push('test(' + literal('Replay ' + ir.sessionId) + ', async ({ page }) => {');
  for (const signature of ir.errorSignatures) lines.push('  // Error signature ' + literal(signature));
  const push = (items: string[] | undefined) => { for (const item of items ?? []) lines.push('  ' + item); };
  push(checks?.setup);
  const initial = destination(ir.startUrl);
  const first = ir.steps[0]!;
  if (first.type !== 'navigate' || destination(first.url) !== initial) {
    lines.push('  await page.goto(' + address(ir.startUrl) + ');');
  }
  for (const step of ir.steps) {
    push(checks?.before.get(step.order));
    const line = step.type === 'navigate'
      ? 'await page.' + (isSpaNavigation(step) ? 'waitForURL' : 'goto') +
        '(' + address(step.url) + ');'
      : actionCode(step);
    lines.push('  ' + line);
    push(checks?.after.get(step.order));
  }
  push(checks?.end);
  const missing = ir.steps.filter(step => step.type !== 'navigate' && actionCode(step).startsWith('//')).length;
  if (checks && missing) {
    // After the checks: the error can still fail the test, but its absence proves nothing yet.
    lines.push('  test.fixme(true, ' + literal('Còn ' + missing + ' bước cần bổ sung, chưa thể kết luận đã sửa') + ');');
  }
  lines.push('});', '');
  return lines.join('\n');
}
