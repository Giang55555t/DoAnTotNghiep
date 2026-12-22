import type { IrStep, SelectedLocator, SessionIr } from '@bug-repro/shared';

export interface GenerateOptions {
  allowedOrigins?: readonly string[];
}

// Only these test parameters may read environment variables in the exported file.
const parameters = new Set([
  'PASSWORD', 'OTP_CODE', 'CARD_NUMBER', 'CARD_CVV', 'CARD_EXP', 'SECRET_TOKEN', 'SENSITIVE_INPUT'
]);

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

  const lines = ["import { test } from '@playwright/test';", ''];
  const keys = new Set([...ir.requiredParams, ...ir.steps.flatMap(s => s.paramKey ? [s.paramKey] : [])]);
  for (const key of keys) {
    if (!parameters.has(key)) throw new Error('Unknown test parameter');
    lines.push('// TODO: cung cấp giá trị thử nghiệm', 'const ' + key + ' = process.env.' + key + " ?? '';");
  }
  if (keys.size) lines.push('');
  lines.push('test(' + literal('Replay ' + ir.sessionId) + ', async ({ page }) => {');
  for (const signature of ir.errorSignatures) lines.push('  // Error signature ' + literal(signature));
  const initial = destination(ir.startUrl);
  const first = ir.steps[0]!;
  if (first.type !== 'navigate' || destination(first.url) !== initial) {
    lines.push('  await page.goto(' + literal(initial) + ');');
  }
  for (const step of ir.steps) {
    const line = step.type === 'navigate'
      ? 'await page.' + (step.notes.some(n => n === 'pushState' || n === 'replaceState') ? 'waitForURL' : 'goto') +
        '(' + literal(destination(step.url)) + ');'
      : actionCode(step);
    lines.push('  ' + line);
  }
  lines.push('});', '');
  return lines.join('\n');
}
