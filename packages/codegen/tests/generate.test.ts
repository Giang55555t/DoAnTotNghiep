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
  expect(code.match(/TODO/g)).toHaveLength(3);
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
