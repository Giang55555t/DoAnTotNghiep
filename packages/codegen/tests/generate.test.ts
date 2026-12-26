import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';
import type { IrStep, SessionIr } from '@bug-repro/shared';
import { generateSpec } from '../src/index.js';

const locator = { strategy: 'testid', value: 'coupon', confidence: 1, unique: true } as const;
function spec(...steps: Partial<IrStep>[]): SessionIr {
  return {
    sessionId: 's1', appVersion: '1', startUrl: 'http://localhost:3000/',
    requiredParams: [], errorSignatures: [], warnings: [],
    steps: steps.map((step, i) => ({
      order: i + 1, type: 'click', status: 'ready', url: '/', notes: [], sourceEventIds: [], ...step
    }))
  };
}

function compile(ir: SessionIr) {
  const code = generateSpec(ir);
  const result = ts.transpileModule(code, { fileName: 'replay.spec.ts', reportDiagnostics: true });
  expect(result.diagnostics).toEqual([]);
  return code;
}

it('matches the replay golden file including select, unchecked and masked values', () => {
  const code = compile(spec(
    { type: 'fill', locator: { ...locator, strategy: 'label', value: 'Password' },
      status: 'needs_input', paramKey: 'PASSWORD', value: 'must-not-appear' },
    { type: 'select', locator, value: 'SALE10' },
    { type: 'check', locator: { ...locator, strategy: 'id', value: 'remember' }, value: false },
    { locator: { ...locator, strategy: 'role', value: 'button', roleName: 'Pay' } },
    { type: 'navigate', url: '/orders' }
  ));
  const golden = readFileSync(new URL('./replay.golden.txt', import.meta.url), 'utf8');
  expect(code.trim()).toBe(golden.replace(/\r\n/g, '\n').trim());
});

it('escapes special characters in strings, IDs and comments', () => {
  const value = "'\"\\\n\r";
  const code = compile(spec(
    { type: 'fill', value, locator },
    { locator: { ...locator, strategy: 'id', value: 'name:a' } },
    { type: 'unsupported', notes: ['drag\n\u2028throw 1'] }
  ));
  expect(code).toContain(JSON.stringify(value));
  expect(code).toContain(JSON.stringify('#name\\3a a'));
  expect(code).not.toContain('\u2028');
});

it('emits TODOs for missing, ambiguous or unsupported steps without guessing', () => {
  const code = compile(spec({}, { locator: { ...locator, unique: false } }, { type: 'unsupported' }));
  // Three steps plus the expected business result.
  expect(code.match(/TODO/g)).toHaveLength(4);
  expect(code).not.toMatch(/\.nth\(|\.click\(/);
});

it('avoids repeating initial navigation', () => {
  expect(compile(spec({ type: 'navigate' })).match(/page.goto/g)).toHaveLength(1);
});

it('blocks untrusted origins, credentials and environment variables', () => {
  for (const url of ['https://example.org', '//other.test', 'http://root@localhost:3000', 'file:///tmp']) {
    expect(() => generateSpec(spec({ type: 'navigate', url }))).toThrow(/allowed origins/);
  }
  expect(() => generateSpec(spec({ type: 'fill', locator, paramKey: 'PATH' }))).toThrow(/parameter/);
  const staging = { ...spec({ locator }), startUrl: 'https://staging.example.org' };
  expect(() => generateSpec(staging)).toThrow(/allowed origins/);
  expect(generateSpec(staging, { allowedOrigins: [staging.startUrl] })).toContain(staging.startUrl);
});

it('fails the exported test while a recorded page error is still present', () => {
  const ir = spec({ locator });
  ir.errorSignatures = [
    { kind: 'js_error', urlPattern: '/', messagePattern: 'Uncaught TypeError: a.b (reading [x]) :uuid', relatedStepOrder: 1 },
    { kind: 'unhandled_rejection', urlPattern: '/', messagePattern: 'Unhandled rejection' }
  ];
  const code = compile(ir);
  expect(code).toContain("import { expect, test }");
  const source = JSON.parse(/new RegExp\(("(?:\\.|[^"\\])*"), 'i'\)/.exec(code)![1]!);
  expect(new RegExp(source, 'i').test('TypeError: a.b (reading [x]) 123e4567-e89b-12d3-a456-426614174000')).toBe(true);
  expect(new RegExp(source, 'i').test('TypeError: other')).toBe(false);
  // A generic message identifies nothing, so any page error counts.
  expect(code).toContain('expect(pageErrors).toEqual([]);');
  expect(code.indexOf("page.on('pageerror'")).toBeLessThan(code.indexOf('page.goto'));
});

it('waits for the failing request from before its triggering action', () => {
  const ir = spec({ locator }, { type: 'navigate', url: '/orders/7', notes: ['pushState'] });
  const signature = { kind: 'network_error', httpStatus: 500, httpMethod: 'GET', messagePattern: 'HTTP 500' } as const;
  ir.errorSignatures = [
    { ...signature, urlPattern: '/api/orders/:id', relatedStepOrder: 2 },
    { ...signature, urlPattern: '/api/orders/:id', httpStatus: 502, relatedStepOrder: 2 }
  ];
  const code = compile(ir);
  expect(code.match(/waitForResponse/g)).toHaveLength(1);
  expect(code).toContain('^/api/orders/[^/]+$');
  const order = ['waitForResponse', '.click()', 'waitForURL', 'toBeLessThan(400)'].map(text => code.indexOf(text));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order[0]).toBeGreaterThan(0);
});

it('maps every navigation onto the test environment instead of the recorded site', () => {
  const recorded = 'https://shop.example';
  const ir = { ...spec({ locator }, { type: 'navigate', url: recorded + '/cart?a=1', notes: ['pushState'] },
    { type: 'navigate', url: recorded + '/pay' }), startUrl: recorded + '/products' };
  const code = generateSpec(ir, { allowedOrigins: [recorded], baseUrl: 'https://staging.example' });
  expect(ts.transpileModule(code, { reportDiagnostics: true }).diagnostics).toEqual([]);
  expect(code).not.toContain(recorded);
  expect(code).toContain('process.env.BASE_URL ?? "https://staging.example"');
  expect(code.match(/BASE_URL \+ "\/(products|cart\?a=1|pay)"/g)).toHaveLength(3);
});

it('leaves a TODO when an assertion cannot be derived and can omit assertions', () => {
  const ir = spec({ locator: { ...locator, unique: false } });
  ir.errorSignatures = [
    { kind: 'network_error', urlPattern: '/api/a', messagePattern: 'HTTP 500', httpStatus: 500, relatedStepOrder: 1 },
    { kind: 'network_error', urlPattern: '/api/b', messagePattern: 'HTTP 500', httpStatus: 500 },
    { kind: 'business_error', urlPattern: '/', messagePattern: 'Sai\n mã' }
  ];
  const code = compile(ir);
  expect(code).not.toContain('waitForResponse');
  expect(code.match(/TODO/g)).toHaveLength(5);
  expect(generateSpec(ir, { assertions: false })).not.toMatch(/expect|waitForTimeout/);
});

it('exports keys, the recorded viewport and an optional sign-in state', () => {
  const ir = { ...spec({ type: 'press', value: 'Enter', locator }, { type: 'press', value: 'Escape' }), viewport: { width: 390, height: 800 } };
  const code = compile(ir);
  expect(code).toContain('page.getByTestId("coupon").press("Enter")');
  expect(code).toContain('page.keyboard.press("Escape")');
  expect(code).toContain('test.use({ viewport: { width: 390, height: 800 } });');
  expect(generateSpec(ir, { signedIn: true })).toContain('storageState: process.env.STORAGE_STATE');
});

it('never lets an exported test pass when steps are missing', () => {
  const ir = spec({ type: 'click', locator }, { type: 'unsupported', status: 'unsupported', notes: ['Kéo thả'] });
  const lines = compile(ir).trim().split('\n');
  expect(lines.at(-2)).toContain('test.fixme(true, ');
  expect(lines.at(-2)).toContain('1 bước');
  expect(generateSpec(ir, { assertions: false })).not.toContain('fixme');
  expect(generateSpec(spec({ type: 'click', locator }))).not.toContain('fixme');
});
